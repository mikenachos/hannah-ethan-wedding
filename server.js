import express from 'express';
import cors from 'cors';
import { open } from 'sqlite';
import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8000;

// Enable JSON body parsing and CORS
app.use(express.json());
app.use(cors());

// Configure database path
const dbDir = process.env.DATABASE_DIR || '.';
const dbPath = path.join(dbDir, 'wedding.db');

// Ensure database directory exists
if (dbDir !== '.' && !fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let db;

// Initialize Database
async function initDb() {
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  // Create guests table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      firstName TEXT,
      lastName TEXT,
      name TEXT,
      email TEXT,
      mobile TEXT,
      household TEXT,
      tier TEXT,
      plusOne INTEGER DEFAULT 0,
      note TEXT,
      street TEXT,
      suite TEXT,
      city TEXT,
      state TEXT,
      zip TEXT,
      country TEXT,
      infoCompleted INTEGER DEFAULT 0,
      addedBy TEXT DEFAULT 'system',
      addedAt TEXT,
      giftRegistry INTEGER DEFAULT 0,
      honorific TEXT DEFAULT '',
      inviteType TEXT DEFAULT ''
    )
  `);

  // Create rsvps table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS rsvps (
      email TEXT PRIMARY KEY,
      name TEXT,
      attendance TEXT,
      tier TEXT,
      meal TEXT,
      dietary TEXT,
      timestamp TEXT
    )
  `);

  // Create settings table for Section Visibility Controls
  await db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  // Safe migrations for existing databases
  try {
    await db.exec("ALTER TABLE guests ADD COLUMN addedBy TEXT DEFAULT 'system'");
  } catch (e) { /* already exists */ }
  try {
    await db.exec("ALTER TABLE guests ADD COLUMN addedAt TEXT");
  } catch (e) { /* already exists */ }
  try {
    await db.exec("ALTER TABLE guests ADD COLUMN giftRegistry INTEGER DEFAULT 0");
  } catch (e) { /* already exists */ }
  try {
    await db.exec("ALTER TABLE guests ADD COLUMN honorific TEXT DEFAULT ''");
  } catch (e) { /* already exists */ }
  try {
    await db.exec("ALTER TABLE guests ADD COLUMN inviteType TEXT DEFAULT ''");
  } catch (e) { /* already exists */ }

  // Backfill existing records with default timestamp if blank
  try {
    await db.run("UPDATE guests SET addedAt = ? WHERE addedAt IS NULL OR addedAt = ''", new Date().toISOString());
  } catch (e) {
    console.error('Error backfilling addedAt for existing records:', e);
  }

  // Seed default admin logins if empty
  const count = await db.get('SELECT COUNT(*) as count FROM guests');
  if (count.count === 0) {
    const defaultAdmins = [
      {
        firstName: 'Hannah',
        lastName: 'Levine',
        name: 'Hannah Levine',
        email: 'hannah@example.com',
        mobile: '',
        household: 'Levine-Nachmani-Hannah',
        tier: 'admin',
        plusOne: 1,
        note: 'Bride & Admin'
      },
      {
        firstName: 'Ethan',
        lastName: 'Nachmani',
        name: 'Ethan Nachmani',
        email: 'ethan@example.com',
        mobile: '',
        household: 'Levine-Nachmani-Hannah',
        tier: 'admin',
        plusOne: 1,
        note: 'Groom & Admin'
      },
      {
        firstName: 'System',
        lastName: 'Admin',
        name: 'Hannah & Ethan (Admin)',
        email: 'admin@biltmore.com',
        mobile: '',
        household: 'Biltmore-Admins-System',
        tier: 'admin',
        plusOne: 1,
        note: 'System Admin'
      },
      {
        firstName: 'Ethan & Hannah',
        lastName: 'Admin',
        name: 'Ethan & Hannah (Admin)',
        email: 'admin@nachmani.com',
        mobile: '',
        household: 'Nachmani-Admins-Ethan',
        tier: 'admin',
        plusOne: 1,
        note: 'System Admin'
      }
    ];

    for (const admin of defaultAdmins) {
      await db.run(
        `INSERT INTO guests (
          firstName, lastName, name, email, mobile, household, tier, plusOne, note,
          street, suite, city, state, zip, country, infoCompleted, addedBy, addedAt, giftRegistry
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', '', 'US', 0, 'system', ?, 1)`,
        admin.firstName, admin.lastName, admin.name, admin.email, admin.mobile,
        admin.household, admin.tier, admin.plusOne, admin.note, new Date().toISOString()
      );
    }
    console.log('Seeded database with default admin accounts.');
  }

  // Seed default section visibility settings if empty
  const settingsCount = await db.get('SELECT COUNT(*) as count FROM settings');
  if (settingsCount.count === 0) {
    await db.run("INSERT INTO settings (key, value) VALUES ('itinerary', '1')");
    await db.run("INSERT INTO settings (key, value) VALUES ('accommodations', '1')");
    await db.run("INSERT INTO settings (key, value) VALUES ('registry', '1')");
    await db.run("INSERT INTO settings (key, value) VALUES ('rsvp', '1')");
    console.log('Seeded database with default section visibility settings.');
  }
}

// REST API Endpoints

// GET visibility settings
app.get('/api/settings', async (req, res) => {
  try {
    const rows = await db.all('SELECT * FROM settings');
    const settings = {};
    rows.forEach(r => {
      settings[r.key] = r.value === '1';
    });
    res.json(settings);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST update visibility settings
app.post('/api/settings', async (req, res) => {
  try {
    const settings = req.body;
    for (const [key, val] of Object.entries(settings)) {
      await db.run(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        key, val ? '1' : '0'
      );
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/guests', async (req, res) => {
  try {
    const rows = await db.all('SELECT * FROM guests');
    const mapped = rows.map(r => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      name: r.name,
      email: r.email,
      mobile: r.mobile,
      household: r.household,
      tier: r.tier,
      plusOne: !!r.plusOne,
      note: r.note,
      address: {
        street: r.street || '',
        suite: r.suite || '',
        city: r.city || '',
        state: r.state || '',
        zip: r.zip || '',
        country: r.country || 'US'
      },
      infoCompleted: !!r.infoCompleted,
      addedBy: r.addedBy || 'system',
      addedAt: r.addedAt || '',
      giftRegistry: !!r.giftRegistry,
      honorific: r.honorific || '',
      inviteType: r.inviteType || ''
    }));
    res.json(mapped);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/guests/add', async (req, res) => {
  try {
    const g = req.body;
    // Check duplicates by name and household
    const duplicate = await db.get(
      `SELECT * FROM guests WHERE LOWER(name) = ? AND LOWER(household) = ?`,
      g.name.toLowerCase(), g.household.toLowerCase()
    );
    if (duplicate) {
      return res.json({ success: false, message: 'A guest with this name already exists in this household.' });
    }

    const addr = g.address || {};
    const addedBy = g.addedBy || 'system';
    const addedAt = g.addedAt || new Date().toISOString();
    const giftRegistry = g.giftRegistry ? 1 : 0;
    const honorific = g.honorific || '';

    await db.run(
      `INSERT INTO guests (
        firstName, lastName, name, email, mobile, household, tier, plusOne, note,
        street, suite, city, state, zip, country, infoCompleted, addedBy, addedAt, giftRegistry, honorific
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      g.firstName, g.lastName, g.name, g.email || '', g.mobile || '', g.household, g.tier,
      g.plusOne ? 1 : 0, g.note || '',
      addr.street || '', addr.suite || '', addr.city || '', addr.state || '', addr.zip || '', addr.country || 'US',
      g.infoCompleted ? 1 : 0,
      addedBy, addedAt, giftRegistry, honorific
    );
    res.json({ success: true, guest: g });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/guests/update', async (req, res) => {
  try {
    const { id, originalIdentifier, updatedGuestData } = req.body;
    let guest = null;

    if (id !== undefined && id !== null) {
      guest = await db.get(`SELECT * FROM guests WHERE id = ?`, id);
    } else if (originalIdentifier) {
      const cleanTerm = originalIdentifier.trim().toLowerCase();
      guest = await db.get(
        `SELECT * FROM guests WHERE LOWER(email) = ? OR mobile = ? OR LOWER(name) = ?`,
        cleanTerm, cleanTerm, cleanTerm
      );
    }

    if (!guest) {
      return res.status(404).json({ success: false, message: 'Guest not found' });
    }

    const firstName = updatedGuestData.firstName !== undefined ? updatedGuestData.firstName : guest.firstName;
    const lastName = updatedGuestData.lastName !== undefined ? updatedGuestData.lastName : guest.lastName;
    const name = `${firstName} ${lastName}`;
    const email = updatedGuestData.email !== undefined ? updatedGuestData.email : guest.email;
    const mobile = updatedGuestData.mobile !== undefined ? updatedGuestData.mobile : guest.mobile;
    const household = updatedGuestData.household !== undefined ? updatedGuestData.household : guest.household;
    const tier = updatedGuestData.tier !== undefined ? updatedGuestData.tier : guest.tier;
    const plusOne = updatedGuestData.plusOne !== undefined ? (updatedGuestData.plusOne ? 1 : 0) : guest.plusOne;
    const note = updatedGuestData.note !== undefined ? updatedGuestData.note : guest.note;
    const infoCompleted = updatedGuestData.infoCompleted !== undefined ? (updatedGuestData.infoCompleted ? 1 : 0) : guest.infoCompleted;
    const giftRegistry = updatedGuestData.giftRegistry !== undefined ? (updatedGuestData.giftRegistry ? 1 : 0) : guest.giftRegistry;
    const honorific = updatedGuestData.honorific !== undefined ? updatedGuestData.honorific : (guest.honorific || '');

    let street = guest.street;
    let suite = guest.suite;
    let city = guest.city;
    let state = guest.state;
    let zip = guest.zip;
    let country = guest.country;

    if (updatedGuestData.address) {
      const addr = updatedGuestData.address;
      street = addr.street !== undefined ? addr.street : guest.street;
      suite = addr.suite !== undefined ? addr.suite : guest.suite;
      city = addr.city !== undefined ? addr.city : guest.city;
      state = addr.state !== undefined ? addr.state : guest.state;
      zip = addr.zip !== undefined ? addr.zip : guest.zip;
      country = addr.country !== undefined ? addr.country : guest.country;
    }

    // Update
    await db.run(
      `UPDATE guests SET 
        firstName = ?, lastName = ?, name = ?, email = ?, mobile = ?, 
        household = ?, tier = ?, plusOne = ?, note = ?, 
        street = ?, suite = ?, city = ?, state = ?, zip = ?, country = ?, 
        infoCompleted = ?, giftRegistry = ?, honorific = ?
      WHERE id = ?`,
      firstName, lastName, name, email, mobile,
      household, tier, plusOne, note,
      street, suite, city, state, zip, country,
      infoCompleted, giftRegistry, honorific, guest.id
    );

    // Sync household addresses
    if (updatedGuestData.address && household) {
      await db.run(
        `UPDATE guests SET 
          street = ?, suite = ?, city = ?, state = ?, zip = ?, country = ?
        WHERE household = ?`,
        street, suite, city, state, zip, country, household
      );
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/household/update', async (req, res) => {
  try {
    const { householdId, address, updatedMembers } = req.body;
    
    // Fetch all guests in that household
    const guests = await db.all('SELECT * FROM guests WHERE household = ?', householdId);
    
    for (const g of guests) {
      // Find matching member in the form input list by unique database ID
      const match = updatedMembers.find(m => m.id === g.id) || {};
      
      const firstName = match.firstName !== undefined ? match.firstName : g.firstName;
      const lastName = match.lastName !== undefined ? match.lastName : g.lastName;
      const name = `${firstName} ${lastName}`;
      const email = match.email !== undefined ? match.email : g.email;
      const mobile = match.mobile !== undefined ? match.mobile : g.mobile;
      const honorific = match.honorific !== undefined ? match.honorific : (g.honorific || '');
      
      const street = address.street !== undefined ? address.street : g.street;
      const suite = address.suite !== undefined ? address.suite : g.suite;
      const city = address.city !== undefined ? address.city : g.city;
      const state = address.state !== undefined ? address.state : g.state;
      const zip = address.zip !== undefined ? address.zip : g.zip;
      const country = address.country !== undefined ? address.country : g.country;
      
      await db.run(
        `UPDATE guests SET 
          firstName = ?, lastName = ?, name = ?, email = ?, mobile = ?, honorific = ?,
          street = ?, suite = ?, city = ?, state = ?, zip = ?, country = ?, 
          infoCompleted = 1
        WHERE id = ?`,
        firstName, lastName, name, email, mobile, honorific,
        street, suite, city, state, zip, country,
        g.id
      );
    }
    
    // Fetch and return the updated household members
    const updated = await db.all('SELECT * FROM guests WHERE household = ?', householdId);
    const mapped = updated.map(r => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      name: r.name,
      email: r.email,
      mobile: r.mobile,
      household: r.household,
      tier: r.tier,
      plusOne: !!r.plusOne,
      note: r.note,
      address: {
        street: r.street || '',
        suite: r.suite || '',
        city: r.city || '',
        state: r.state || '',
        zip: r.zip || '',
        country: r.country || 'US'
      },
      infoCompleted: !!r.infoCompleted,
      addedBy: r.addedBy || 'system',
      addedAt: r.addedAt || '',
      giftRegistry: !!r.giftRegistry,
      honorific: r.honorific || '',
      inviteType: r.inviteType || ''
    }));
    
    res.json({ success: true, guests: mapped });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/household/invite-type', async (req, res) => {
  try {
    const { householdId, inviteType } = req.body;
    if (!householdId) {
      return res.status(400).json({ success: false, message: 'householdId is required' });
    }
    const cleanType = ['physical', 'evite'].includes(inviteType) ? inviteType : '';
    await db.run(
      'UPDATE guests SET inviteType = ? WHERE household = ?',
      cleanType, householdId
    );
    res.json({ success: true, inviteType: cleanType });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/guests/delete', async (req, res) => {
  try {
    const { identifier } = req.body;
    const cleanTerm = identifier.trim().toLowerCase();
    await db.run(
      `DELETE FROM guests WHERE LOWER(email) = ? OR mobile = ? OR LOWER(name) = ?`,
      cleanTerm, cleanTerm, cleanTerm
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/import', async (req, res) => {
  try {
    const { newGuests } = req.body;
    if (!Array.isArray(newGuests)) {
      return res.status(400).json({ success: false, message: 'Invalid guests list format' });
    }

    let imported = 0;
    let skipped = 0;

    for (const g of newGuests) {
      // Check duplicates by name and unique household
      const duplicate = await db.get(
        `SELECT * FROM guests WHERE LOWER(name) = ? AND LOWER(household) = ?`,
        g.name.toLowerCase(), g.household.toLowerCase()
      );
      if (duplicate) {
        skipped++;
        continue;
      }

      const addr = g.address || {};
      const addedBy = g.addedBy || 'import';
      const addedAt = g.addedAt || new Date().toISOString();
      const giftRegistry = g.giftRegistry ? 1 : 0;
      const honorific = g.honorific || '';

      await db.run(
        `INSERT INTO guests (
          firstName, lastName, name, email, mobile, household, tier, plusOne, note,
          street, suite, city, state, zip, country, infoCompleted, addedBy, addedAt, giftRegistry, honorific
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        g.firstName, g.lastName, g.name, g.email || '', g.mobile || '', g.household, g.tier,
        g.plusOne ? 1 : 0, g.note || '',
        addr.street || '', addr.suite || '', addr.city || '', addr.state || '', addr.zip || '', addr.country || 'US',
        g.infoCompleted ? 1 : 0,
        addedBy, addedAt, giftRegistry, honorific
      );
      imported++;
    }

    res.json({ success: true, message: `Successfully imported ${imported} guests. Skipped ${skipped} duplicates.` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/rsvps', async (req, res) => {
  try {
    const rows = await db.all('SELECT * FROM rsvps');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/rsvp', async (req, res) => {
  try {
    const { email, name, attendance, tier, meal, dietary } = req.body;
    const timestamp = new Date().toISOString();

    await db.run(
      `INSERT INTO rsvps (email, name, attendance, tier, meal, dietary, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         name = excluded.name,
         attendance = excluded.attendance,
         tier = excluded.tier,
         meal = excluded.meal,
         dietary = excluded.dietary,
         timestamp = excluded.timestamp`,
      email, name, attendance, tier, meal, dietary, timestamp
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Serve frontend static files
app.use(express.static(path.join(__dirname)));

// Fallback for SPA routing if needed
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Start server after DB is ready
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to initialize database', err);
});
