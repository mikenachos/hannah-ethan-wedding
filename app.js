/**
 * BLACK-TIE EDITORIAL WEDDING INTERACTIVE CONTROLLER
 * Private Access Gatekeeper & Security Route Guard
 * Hannah Levine & Ethan Nachmani — March 26-28, 2027
 */

import { 
  lookupGuestEntitlement, 
  GUEST_TIERS, 
  EVENTS_LIST, 
  getGuestList, 
  addGuest, 
  deleteGuest, 
  getRsvpList, 
  saveRsvp,
  updateHouseholdInfo,
  normalizePhone,
  importGuestsFromCSV,
  updateGuestDirectly,
  updateGuestById,
  updateHouseholdInviteType
} from './invitees.js';

const HONORIFIC_OPTIONS = ['Mr.', 'Mrs.', 'Ms.', 'Miss', 'Dr.', 'Rabbi', 'Cantor', 'Prof.'];

function buildHonorificOptionsHtml(currentVal) {
  const val = (currentVal || '').trim();
  let html = `<option value="" ${val === '' ? 'selected' : ''}>—</option>`;
  const opts = [...HONORIFIC_OPTIONS];
  if (val && !opts.includes(val)) {
    opts.push(val);
  }
  opts.forEach(opt => {
    html += `<option value="${opt}" ${val === opt ? 'selected' : ''}>${opt}</option>`;
  });
  return html;
}

// Application State
let currentGuestState = {
  authenticated: false,
  firstName: '',
  lastName: '',
  name: '',
  email: '',
  mobile: '',
  household: '',
  tier: GUEST_TIERS.WEEKEND,
  plusOne: true,
  infoCompleted: false,
  address: { street: '', suite: '', city: '', state: '', zip: '', country: 'US' }
};

let editingIdentifier = null;

document.addEventListener('DOMContentLoaded', async () => {
  loadSavedGuestSession();
  await syncPageSettings();
  checkRouteGuard();
  initDrawer();
  initEntitlementLookup();
  highlightActiveNav();
  checkContactInfoModal();

  // Show pending toast if any (e.g. from redirect due to disabled page)
  const pendingToast = localStorage.getItem('disabled_section_toast');
  if (pendingToast) {
    showToast(pendingToast);
    localStorage.removeItem('disabled_section_toast');
  }

  // Page specific initializations
  if (document.getElementById('timeline-grid')) {
    initTimeline();
  }

  if (document.getElementById('admin-guest-table-body')) {
    initAdminConsole();
  }

  if (document.getElementById('rsvp-page-form')) {
    initRSVPPageForm();
  }
});

/* ==========================================================================
   1. ROUTE GUARD & SECURITY GATEKEEPER
   ========================================================================== */

function checkRouteGuard() {
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  const isGatekeeperPage = (currentPath === 'index.html' || currentPath === '');

  if (!currentGuestState.authenticated && !isGatekeeperPage) {
    // Redirect unverified guests to the gatekeeper landing page
    window.location.href = 'index.html';
    return;
  }

  // Redirect if section is disabled by admin
  if (currentGuestState.authenticated && currentGuestState.tier !== GUEST_TIERS.ADMIN) {
    const settings = getPageSettings();
    let isPageDisabled = false;
    let sectionName = '';

    if (currentPath === 'itinerary.html' && !settings.itinerary) {
      isPageDisabled = true;
      sectionName = 'Itinerary';
    } else if (currentPath === 'accommodations.html' && !settings.accommodations) {
      isPageDisabled = true;
      sectionName = 'Accommodations';
    } else if (currentPath === 'registry.html' && (!settings.registry || !currentGuestState.giftRegistry)) {
      isPageDisabled = true;
      sectionName = 'Registry';
    } else if (currentPath === 'rsvp.html' && !settings.rsvp) {
      isPageDisabled = true;
      sectionName = 'RSVP';
    }

    if (isPageDisabled) {
      localStorage.setItem('disabled_section_toast', `THE ${sectionName.toUpperCase()} SECTION IS TEMPORARILY DISABLED BY THE COUPLE.`);
      window.location.href = 'invitation.html';
    }
  }
}

/* ==========================================================================
   2. DRAWER & NAVIGATION CONTROLLER
   ========================================================================== */

function initDrawer() {
  const toggleBtn = document.getElementById('nav-toggle-btn');
  const closeBtn = document.getElementById('drawer-close-btn');
  const overlay = document.getElementById('drawer-overlay');
  const drawer = document.getElementById('slide-drawer');

  function openDrawer() {
    if (overlay) overlay.classList.add('active');
    if (drawer) drawer.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    if (overlay) overlay.classList.remove('active');
    if (drawer) drawer.classList.remove('active');
    document.body.style.overflow = '';
  }

  if (toggleBtn) toggleBtn.addEventListener('click', openDrawer);
  if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
  if (overlay) overlay.addEventListener('click', closeDrawer);
}

function highlightActiveNav() {
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  const links = document.querySelectorAll('.drawer-link');
  
  links.forEach(link => {
    const href = link.getAttribute('href');
    if (href === currentPath || (currentPath === '' && href === 'index.html')) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });
}

/* ==========================================================================
   3. GUEST ENTITLEMENT SESSION MANAGER
   ========================================================================== */

function initEntitlementLookup() {
  const lookupForm = document.getElementById('entitlement-lookup-form');
  const lookupInput = document.getElementById('lookup-email-input');
  const badgeBtn = document.getElementById('header-access-badge');
  const resetBtn = document.getElementById('drawer-reset-session');

  // Input formatter for phone number on lookup screen
  if (lookupInput) {
    lookupInput.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val && /^\+?[\d\s()-.]{2,}/.test(val) && !val.includes('@')) {
        let clean = val.replace(/[^\d]/g, '');
        if (clean.length > 10) clean = clean.slice(0, 10);
        if (clean.length > 6) {
          e.target.value = `(${clean.slice(0, 3)}) ${clean.slice(3, 6)}-${clean.slice(6)}`;
        } else if (clean.length > 3) {
          e.target.value = `(${clean.slice(0, 3)}) ${clean.slice(3)}`;
        } else {
          e.target.value = clean;
        }
      }
    });
  }

  if (lookupForm) {
    lookupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inputVal = lookupInput.value.trim();
      if (!inputVal) return;

      const result = await lookupGuestEntitlement(inputVal);

      if (result.found) {
        currentGuestState = {
          authenticated: true,
          firstName: result.guest.firstName || '',
          lastName: result.guest.lastName || '',
          name: result.guest.name || '',
          email: result.guest.email || '',
          mobile: result.guest.mobile || '',
          household: result.guest.household || '',
          tier: result.guest.tier,
          plusOne: result.guest.plusOne,
          infoCompleted: result.guest.infoCompleted || false,
          address: result.guest.address || { street: '', suite: '', city: '', state: '', zip: '', country: 'US' },
          giftRegistry: !!result.guest.giftRegistry
        };

        saveGuestSession();
        updateUIForEntitlement();

        if (result.guest.tier === GUEST_TIERS.ADMIN) {
          showToast('ADMIN UNLOCKED — NAVIGATING TO ADMIN CONSOLE...');
          setTimeout(() => { window.location.href = 'admin.html'; }, 1000);
        } else {
          showToast(`INVITATION VERIFIED — WELCOME ${result.guest.firstName.toUpperCase()}`);
          setTimeout(() => { window.location.href = 'invitation.html'; }, 1000);
        }
      } else {
        showToast('ACCESS DENIED: EMAIL OR PHONE NOT FOUND. CONTACT HANNAH & ETHAN.');
      }
    });
  }

  if (badgeBtn) {
    badgeBtn.addEventListener('click', () => {
      if (currentGuestState.authenticated) {
        window.location.href = 'rsvp.html';
      } else {
        window.location.href = 'index.html';
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      currentGuestState = {
        authenticated: false,
        firstName: '',
        lastName: '',
        name: '',
        email: '',
        mobile: '',
        household: '',
        tier: GUEST_TIERS.WEEKEND,
        plusOne: true,
        infoCompleted: false,
        address: { street: '', suite: '', city: '', state: '', zip: '', country: 'US' }
      };
      localStorage.removeItem('hannah_ethan_guest');
      localStorage.removeItem('ethan_hannah_guest');
      showToast('SESSION LOCKED — RETURNING TO GATEKEEPER');
      setTimeout(() => { window.location.href = 'index.html'; }, 800);
    });
  }
}

/* ==========================================================================
   PAGE VISIBILITY SETTINGS HELPERS
   ========================================================================== */

export function getPageSettings() {
  const stored = localStorage.getItem('hannah_ethan_page_settings');
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch (e) {
      console.error(e);
    }
  }
  const defaults = {
    itinerary: true,
    accommodations: true,
    registry: true,
    rsvp: true
  };
  localStorage.setItem('hannah_ethan_page_settings', JSON.stringify(defaults));
  return defaults;
}

export async function savePageSettings(settings) {
  localStorage.setItem('hannah_ethan_page_settings', JSON.stringify(settings));
  try {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
  } catch (e) {
    console.error('Failed to save settings to server', e);
  }
}

export async function syncPageSettings() {
  try {
    const res = await fetch('/api/settings');
    if (res.ok) {
      const settings = await res.json();
      localStorage.setItem('hannah_ethan_page_settings', JSON.stringify(settings));
    }
  } catch (e) {
    console.error('Failed to sync page settings', e);
  }
}

function loadSavedGuestSession() {
  const saved = localStorage.getItem('hannah_ethan_guest') || localStorage.getItem('ethan_hannah_guest');
  if (saved) {
    try {
      currentGuestState = JSON.parse(saved);
      updateUIForEntitlement();
    } catch (e) {
      console.error('Error loading session', e);
    }
  } else {
    updateUIForEntitlement();
  }
}

function saveGuestSession() {
  localStorage.setItem('hannah_ethan_guest', JSON.stringify(currentGuestState));
}

function updateUIForEntitlement() {
  const badgeText = document.getElementById('badge-tier-text');
  const drawerStatusVal = document.getElementById('drawer-status-value');
  const adminDrawerLink = document.getElementById('drawer-admin-link');
  const protectedLinks = document.querySelectorAll('.protected-nav-link');

  const tierDisplayNames = {
    admin: 'Admin',
    weekend: 'Weekend',
    wedding_only: 'Wedding'
  };

  const displayTier = tierDisplayNames[currentGuestState.tier] || currentGuestState.tier || '';

  if (badgeText) {
    badgeText.textContent = currentGuestState.authenticated 
      ? `${currentGuestState.firstName || currentGuestState.name.split(' ')[0]} — ${displayTier.toUpperCase()}`
      : 'PRIVATE ACCESS GATEKEEPER';
  }

  if (drawerStatusVal) {
    drawerStatusVal.textContent = currentGuestState.authenticated
      ? `${currentGuestState.name} (${displayTier})`
      : 'Session Locked / Unverified';
  }

  if (adminDrawerLink) {
    adminDrawerLink.style.display = (currentGuestState.tier === GUEST_TIERS.ADMIN) ? 'flex' : 'none';
  }

  const invitationFooterNote = document.getElementById('invitation-footer-note');
  if (invitationFooterNote) {
    if (currentGuestState.tier === GUEST_TIERS.WEEKEND || currentGuestState.tier === GUEST_TIERS.ADMIN) {
      invitationFooterNote.textContent = 'WEEKEND CELEBRATIONS: MARCH 26 – 28, 2027';
      invitationFooterNote.style.display = 'block';
    } else {
      invitationFooterNote.textContent = 'RECEPTION TO FOLLOW';
    }
  }

  // Update footer copy dates dynamically for wedding only guests
  const footerCopy = document.querySelector('.footer-copy');
  if (footerCopy) {
    if (currentGuestState.authenticated && currentGuestState.tier === GUEST_TIERS.WEDDING_ONLY) {
      footerCopy.textContent = 'March 28, 2027 — The Biltmore Hotel, Coral Gables, Florida';
    } else {
      footerCopy.textContent = 'March 26–28, 2027 — The Biltmore Hotel, Coral Gables, Florida';
    }
  }

  // Show/Hide protected links based on authentication
  protectedLinks.forEach(link => {
    if (currentGuestState.authenticated) {
      link.style.opacity = '1';
      link.style.pointerEvents = 'auto';
    } else {
      link.style.opacity = '0.3';
      link.style.pointerEvents = 'none';
    }
  });

  // Dynamically inject "Edit Contact Details" link near the Reset Session button
  const statusCard = document.querySelector('.drawer-status-card');
  if (statusCard) {
    let editBtn = document.getElementById('drawer-edit-contact');
    
    if (currentGuestState.authenticated && currentGuestState.tier !== GUEST_TIERS.ADMIN) {
      if (!editBtn) {
        editBtn = document.createElement('button');
        editBtn.id = 'drawer-edit-contact';
        editBtn.className = 'drawer-status-btn';
        editBtn.style.marginRight = '1.5rem';
        editBtn.style.textDecoration = 'underline';
        editBtn.textContent = 'Edit Contact Details';
        editBtn.addEventListener('click', () => {
          // Close drawer
          const overlay = document.getElementById('drawer-overlay');
          const drawer = document.getElementById('slide-drawer');
          if (overlay) overlay.classList.remove('active');
          if (drawer) drawer.classList.remove('active');
          document.body.style.overflow = '';
          
          // Show contact details modal
          showContactCollectionModal();
        });
        
        const resetBtn = document.getElementById('drawer-reset-session');
        if (resetBtn) {
          resetBtn.parentNode.insertBefore(editBtn, resetBtn);
        }
      }
      editBtn.style.display = 'inline-block';
    } else {
      if (editBtn) {
        editBtn.style.display = 'none';
      }
    }
  }

  // Dynamically hide disabled sections in the drawer
  const pageSettings = getPageSettings();
  const drawerLinks = document.querySelectorAll('.drawer-link');
  drawerLinks.forEach(link => {
    const href = link.getAttribute('href');
    let showLink = true;

    if (href === 'itinerary.html' && !pageSettings.itinerary) showLink = false;
    if (href === 'accommodations.html' && !pageSettings.accommodations) showLink = false;
    if (href === 'registry.html' && (!pageSettings.registry || !currentGuestState.giftRegistry)) showLink = false;
    if (href === 'rsvp.html' && !pageSettings.rsvp) showLink = false;

    // Admin Console link should ONLY show if the user is an admin
    if (href === 'admin.html' && currentGuestState.tier !== GUEST_TIERS.ADMIN) showLink = false;

    // Admins should always see all links so they can preview/test pages!
    if (currentGuestState.tier === GUEST_TIERS.ADMIN) {
      showLink = true;
    }

    if (showLink) {
      link.style.display = 'flex';
    } else {
      link.style.display = 'none';
    }
  });

  if (document.getElementById('timeline-grid')) {
    renderTimeline();
  }
}

/* ==========================================================================
   4. TIMELINE CONTROLLER
   ========================================================================== */

function initTimeline() {
  const pillAll = document.getElementById('pill-view-weekend');
  const pillWedding = document.getElementById('pill-view-wedding');

  if (pillAll) {
    pillAll.addEventListener('click', () => {
      currentGuestState.tier = GUEST_TIERS.WEEKEND;
      pillAll.classList.add('active');
      if (pillWedding) pillWedding.classList.remove('active');
      renderTimeline();
    });
  }

  if (pillWedding) {
    pillWedding.addEventListener('click', () => {
      currentGuestState.tier = GUEST_TIERS.WEDDING_ONLY;
      pillWedding.classList.add('active');
      if (pillAll) pillAll.classList.remove('active');
      renderTimeline();
    });
  }

  renderTimeline();
}

function renderTimeline() {
  const timelineGrid = document.getElementById('timeline-grid');
  if (!timelineGrid) return;

  timelineGrid.innerHTML = '';

  EVENTS_LIST.forEach(event => {
    const isRestricted = (event.tierRequired === GUEST_TIERS.WEEKEND) && (currentGuestState.tier === GUEST_TIERS.WEDDING_ONLY);
    
    // Completely hide restricted weekend events for wedding-only guests
    if (isRestricted) return;

    const card = document.createElement('div');
    card.className = 'timeline-card';

    card.innerHTML = `
      <div class="timeline-date-col">
        <div class="timeline-day">${event.day}</div>
        <div class="timeline-date-str">${event.date}</div>
      </div>
      <div class="timeline-content-col">
        <h4>${event.title}</h4>
        <div class="timeline-meta">
          <span>TIME: ${event.time}</span>
          <span>VENUE: ${event.venue}</span>
          <span>ATTIRE: ${event.attire}</span>
        </div>
        <p class="timeline-desc">${event.description}</p>
      </div>
    `;

    timelineGrid.appendChild(card);
  });
}

/* ==========================================================================
   5. RSVP PAGE FORM
   ========================================================================== */

function initRSVPPageForm() {
  const rsvpForm = document.getElementById('rsvp-page-form');
  if (!rsvpForm) return;

  if (currentGuestState.authenticated) {
    const emailInput = document.getElementById('rsvp-email');
    const nameInput = document.getElementById('rsvp-name');
    const tierSelect = document.getElementById('rsvp-tier');

    if (emailInput) emailInput.value = currentGuestState.email || '';
    if (nameInput) nameInput.value = currentGuestState.name || '';
    if (tierSelect) {
      tierSelect.value = currentGuestState.tier || 'weekend';
      if (currentGuestState.tier !== GUEST_TIERS.ADMIN) {
        tierSelect.disabled = true;
      }
    }
  }

  rsvpForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('rsvp-email').value;
    const name = document.getElementById('rsvp-name').value;
    const attendance = document.querySelector('input[name="attendance"]:checked').value;
    const tier = document.getElementById('rsvp-tier').value;
    const meal = document.getElementById('rsvp-meal').value;
    const dietary = document.getElementById('rsvp-dietary').value;

    saveRsvp({ email, name, attendance, tier, meal, dietary });
    showToast(`RSVP SUBMITTED — THANK YOU, ${name.toUpperCase()}`);
    rsvpForm.reset();
  });
}

/* ==========================================================================
   6. ADMIN SUITE CONTROLLER
   ========================================================================== */

let currentHouseholdQuickFilter = 'missing';
let currentPrinterQuickFilter = 'all';

function initAdminConsole() {
  renderAdminStats();
  renderHouseholdTable();
  renderPrinterTable();
  renderAdminTable();

  // View Switcher Tabs
  const tabHouseholds = document.getElementById('tab-btn-households');
  const tabPrinter = document.getElementById('tab-btn-printer');
  const tabInvitees = document.getElementById('tab-btn-invitees');
  const viewHouseholds = document.getElementById('view-households-container');
  const viewPrinter = document.getElementById('view-printer-container');
  const viewInvitees = document.getElementById('view-invitees-container');
  const householdActions = document.getElementById('household-actions-bar');
  const printerActions = document.getElementById('printer-actions-bar');
  const inviteeActions = document.getElementById('invitee-actions-bar');

  function setActiveAdminTab(tabName) {
    [tabHouseholds, tabPrinter, tabInvitees].forEach(t => t && t.classList.remove('active'));
    [viewHouseholds, viewPrinter, viewInvitees].forEach(v => { if (v) v.style.display = 'none'; });
    [householdActions, printerActions, inviteeActions].forEach(a => { if (a) a.style.display = 'none'; });

    if (tabName === 'households') {
      if (tabHouseholds) tabHouseholds.classList.add('active');
      if (viewHouseholds) viewHouseholds.style.display = 'block';
      if (householdActions) householdActions.style.display = 'flex';
      renderHouseholdTable();
    } else if (tabName === 'printer') {
      if (tabPrinter) tabPrinter.classList.add('active');
      if (viewPrinter) viewPrinter.style.display = 'block';
      if (printerActions) printerActions.style.display = 'flex';
      renderPrinterTable();
    } else if (tabName === 'invitees') {
      if (tabInvitees) tabInvitees.classList.add('active');
      if (viewInvitees) viewInvitees.style.display = 'block';
      if (inviteeActions) inviteeActions.style.display = 'flex';
      renderAdminTable();
    }
  }

  if (tabHouseholds) tabHouseholds.addEventListener('click', () => setActiveAdminTab('households'));
  if (tabPrinter) tabPrinter.addEventListener('click', () => setActiveAdminTab('printer'));
  if (tabInvitees) tabInvitees.addEventListener('click', () => setActiveAdminTab('invitees'));

  // Quick Filters for Households Outreach Tracker
  const hhPills = document.querySelectorAll('#view-households-container .quick-filter-pill');
  hhPills.forEach(pill => {
    pill.addEventListener('click', () => {
      hhPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentHouseholdQuickFilter = pill.getAttribute('data-filter') || 'all';

      const statusSelect = document.getElementById('filter-hh-status');
      if (statusSelect) {
        if (currentHouseholdQuickFilter === 'missing') statusSelect.value = 'missing';
        else if (currentHouseholdQuickFilter === 'completed') statusSelect.value = 'completed';
        else statusSelect.value = '';
      }
      renderHouseholdTable();
    });
  });

  // Quick Filters for Printer / Invitation List
  const printerPills = document.querySelectorAll('#view-printer-container .printer-filter-pill');
  printerPills.forEach(pill => {
    pill.addEventListener('click', () => {
      printerPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentPrinterQuickFilter = pill.getAttribute('data-printer-filter') || 'all';

      const deliverySelect = document.getElementById('filter-pr-delivery');
      if (deliverySelect) {
        if (currentPrinterQuickFilter === 'physical') deliverySelect.value = 'physical';
        else if (currentPrinterQuickFilter === 'evite') deliverySelect.value = 'evite';
        else deliverySelect.value = '';
      }
      renderPrinterTable();
    });
  });

  // Printer column filters
  const prFilterIds = ['filter-pr-household', 'filter-pr-delivery', 'filter-pr-member', 'filter-pr-address', 'filter-pr-tier'];
  prFilterIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        if (id === 'filter-pr-delivery') {
          const val = el.value;
          if (val === 'physical' || val === 'evite') {
            currentPrinterQuickFilter = val;
            printerPills.forEach(p => {
              if (p.getAttribute('data-printer-filter') === val) p.classList.add('active');
              else p.classList.remove('active');
            });
          } else if (currentPrinterQuickFilter === 'physical' || currentPrinterQuickFilter === 'evite') {
            currentPrinterQuickFilter = 'all';
            printerPills.forEach(p => {
              if (p.getAttribute('data-printer-filter') === 'all') p.classList.add('active');
              else p.classList.remove('active');
            });
          }
        }
        renderPrinterTable();
      });
    }
  });

  // Export Printer CSV Button
  const exportPrinterBtn = document.getElementById('btn-export-printer-csv');
  if (exportPrinterBtn) {
    exportPrinterBtn.addEventListener('click', exportPrinterCSV);
  }

  // Household column filters
  const hhFilterIds = ['filter-hh-name', 'filter-hh-status', 'filter-hh-address', 'filter-hh-member', 'filter-hh-contact', 'filter-hh-tier'];
  hhFilterIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        if (id === 'filter-hh-status') {
          const val = el.value;
          currentHouseholdQuickFilter = val || 'all';
          hhPills.forEach(p => {
            if (p.getAttribute('data-filter') === currentHouseholdQuickFilter) p.classList.add('active');
            else p.classList.remove('active');
          });
        }
        renderHouseholdTable();
      });
    }
  });

  // Copy Missing Emails Button
  const copyMissingEmailsBtn = document.getElementById('btn-copy-missing-emails');
  if (copyMissingEmailsBtn) {
    copyMissingEmailsBtn.addEventListener('click', async () => {
      const list = await getGuestList();
      const missingEmails = [];
      list.forEach(g => {
        if (!g.infoCompleted && (!g.address || !g.address.street)) {
          if (g.email && g.email.trim() && g.tier !== GUEST_TIERS.ADMIN) {
            missingEmails.push(g.email.trim());
          }
        }
      });
      const uniqueEmails = [...new Set(missingEmails)];
      if (uniqueEmails.length === 0) {
        showToast('NO MISSING OUTREACH EMAILS FOUND');
        return;
      }
      await navigator.clipboard.writeText(uniqueEmails.join(', '));
      showToast(`COPIED ${uniqueEmails.length} OUTREACH EMAILS TO CLIPBOARD`);
    });
  }

  // Export Households CSV Button
  const exportHouseholdsBtn = document.getElementById('btn-export-households-csv');
  if (exportHouseholdsBtn) {
    exportHouseholdsBtn.addEventListener('click', exportHouseholdsCSV);
  }

  // Attach filter event listeners for Individual Invitee Table
  const filterElements = [
    'filter-household', 'filter-honorific', 'filter-name', 'filter-email', 'filter-mobile',
    'filter-address', 'filter-tier', 'filter-registry', 'filter-rsvp', 'filter-completed',
    'filter-addedby', 'filter-addedat'
  ];
  filterElements.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        renderAdminTable();
      });
    }
  });

  const addGuestForm = document.getElementById('add-guest-form');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const importCsvBtn = document.getElementById('btn-import-csv');
  const csvPasteArea = document.getElementById('csv-paste-area');

  if (addGuestForm) {
    addGuestForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const honorific = document.getElementById('new-guest-honorific')?.value || '';
      const firstName = document.getElementById('new-guest-first').value.trim();
      const lastName = document.getElementById('new-guest-last').value.trim();
      const email = document.getElementById('new-guest-email').value.trim();
      const mobile = document.getElementById('new-guest-mobile').value.trim();
      const household = document.getElementById('new-guest-household').value.trim();
      const tier = document.getElementById('new-guest-tier').value;
      const registryVal = document.getElementById('new-guest-registry').value;
      const note = document.getElementById('new-guest-note').value.trim();

      const res = await addGuest({ 
        honorific,
        firstName, 
        lastName, 
        name: `${firstName} ${lastName}`, 
        email, 
        mobile, 
        household, 
        tier, 
        plusOne: false, 
        note,
        addedBy: currentGuestState.email || 'admin',
        addedAt: new Date().toISOString(),
        giftRegistry: (registryVal === 'yes')
      });

      if (res.success) {
        showToast(`ADDED GUEST: ${firstName.toUpperCase()} ${lastName.toUpperCase()}`);
        addGuestForm.reset();
        await renderAdminStats();
        await renderHouseholdTable();
        await renderPrinterTable();
        await renderAdminTable();
      } else {
        showToast(`ERROR: ${res.message.toUpperCase()}`);
      }
    });
  }

  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', exportGuestListCSV);
  }

  if (importCsvBtn && csvPasteArea) {
    importCsvBtn.addEventListener('click', async () => {
      const csvText = csvPasteArea.value;

      if (!csvText.trim()) {
        showToast('ERROR: CSV DATA BOX IS EMPTY');
        return;
      }

      const res = await importGuestsFromCSV(csvText, currentGuestState.email || 'import');
      if (res.success) {
        showToast(res.message.toUpperCase());
        csvPasteArea.value = '';
        await renderAdminStats();
        await renderHouseholdTable();
        await renderAdminTable();
      } else {
        showToast(`ERROR: ${res.message.toUpperCase()}`);
      }
    });
  }

  // Hook up visibility control checkboxes
  const settings = getPageSettings();
  const toggleItinerary = document.getElementById('toggle-itinerary');
  const toggleAccommodations = document.getElementById('toggle-accommodations');
  const toggleRegistry = document.getElementById('toggle-registry');
  const toggleRsvp = document.getElementById('toggle-rsvp');

  if (toggleItinerary) {
    toggleItinerary.checked = settings.itinerary;
    toggleItinerary.addEventListener('change', (e) => {
      settings.itinerary = e.target.checked;
      savePageSettings(settings);
      showToast(`ITINERARY SECTION ${settings.itinerary ? 'ENABLED' : 'DISABLED'}`);
    });
  }
  if (toggleAccommodations) {
    toggleAccommodations.checked = settings.accommodations;
    toggleAccommodations.addEventListener('change', (e) => {
      settings.accommodations = e.target.checked;
      savePageSettings(settings);
      showToast(`ACCOMMODATIONS SECTION ${settings.accommodations ? 'ENABLED' : 'DISABLED'}`);
    });
  }
  if (toggleRegistry) {
    toggleRegistry.checked = settings.registry;
    toggleRegistry.addEventListener('change', (e) => {
      settings.registry = e.target.checked;
      savePageSettings(settings);
      showToast(`REGISTRY SECTION ${settings.registry ? 'ENABLED' : 'DISABLED'}`);
    });
  }
  if (toggleRsvp) {
    toggleRsvp.checked = settings.rsvp;
    toggleRsvp.addEventListener('change', (e) => {
      settings.rsvp = e.target.checked;
      savePageSettings(settings);
      showToast(`RSVP SECTION ${settings.rsvp ? 'ENABLED' : 'DISABLED'}`);
    });
  }
}

function getEffectiveDeliveryType(h) {
  if (h.inviteType === 'physical' || h.inviteType === 'evite') {
    return h.inviteType;
  }
  const hasAddress = !!(h.address && h.address.street && h.address.street.trim());
  return hasAddress ? 'physical' : 'evite';
}

function groupGuestsByHousehold(list) {
  const householdsMap = {};
  list.forEach(guest => {
    const hhKey = guest.household || 'Unassigned';
    if (!householdsMap[hhKey]) {
      householdsMap[hhKey] = {
        household: hhKey,
        tier: guest.tier,
        address: guest.address || {},
        infoCompleted: false,
        inviteType: guest.inviteType || '',
        members: []
      };
    }
    householdsMap[hhKey].members.push(guest);
    if (guest.infoCompleted) {
      householdsMap[hhKey].infoCompleted = true;
    }
    if (guest.inviteType && !householdsMap[hhKey].inviteType) {
      householdsMap[hhKey].inviteType = guest.inviteType;
    }
    if (guest.address && guest.address.street && !householdsMap[hhKey].address.street) {
      householdsMap[hhKey].address = guest.address;
    }
    if (guest.tier === GUEST_TIERS.ADMIN) householdsMap[hhKey].tier = GUEST_TIERS.ADMIN;
    else if (guest.tier === GUEST_TIERS.WEEKEND && householdsMap[hhKey].tier !== GUEST_TIERS.ADMIN) householdsMap[hhKey].tier = GUEST_TIERS.WEEKEND;
  });
  return Object.values(householdsMap);
}

async function renderAdminStats() {
  const list = await getGuestList();
  const rsvps = await getRsvpList();

  const totalGuestsEl = document.getElementById('stat-total-guests');
  const weekendCountEl = document.getElementById('stat-weekend-count');
  const rsvpAcceptedEl = document.getElementById('stat-rsvp-accepted');
  const totalHouseholdsEl = document.getElementById('stat-total-households');
  const householdsMissingEl = document.getElementById('stat-households-missing');
  const householdsCompletedEl = document.getElementById('stat-households-completed');

  if (totalGuestsEl) totalGuestsEl.textContent = list.length;
  if (weekendCountEl) weekendCountEl.textContent = list.filter(g => g.tier === GUEST_TIERS.WEEKEND || g.tier === GUEST_TIERS.ADMIN).length;
  if (rsvpAcceptedEl) rsvpAcceptedEl.textContent = rsvps.filter(r => r.attendance === 'accept').length;

  const allHh = groupGuestsByHousehold(list);
  const totalHhCount = allHh.length;
  const completedHhCount = allHh.filter(h => h.infoCompleted || (h.address && !!h.address.street)).length;
  const missingHhCount = totalHhCount - completedHhCount;

  if (totalHouseholdsEl) totalHouseholdsEl.textContent = totalHhCount;
  if (householdsMissingEl) householdsMissingEl.textContent = missingHhCount;
  if (householdsCompletedEl) householdsCompletedEl.textContent = completedHhCount;

  const tabMissingBadge = document.getElementById('tab-missing-badge');
  const tabPrinterBadge = document.getElementById('tab-printer-badge');
  const tabInviteesBadge = document.getElementById('tab-invitees-badge');
  const pillMissing = document.getElementById('pill-count-missing');
  const pillCompleted = document.getElementById('pill-count-completed');
  const pillAll = document.getElementById('pill-count-all');

  if (tabMissingBadge) tabMissingBadge.textContent = `${missingHhCount} Missing`;
  if (tabInviteesBadge) tabInviteesBadge.textContent = list.length;
  if (pillMissing) pillMissing.textContent = missingHhCount;
  if (pillCompleted) pillCompleted.textContent = completedHhCount;
  if (pillAll) pillAll.textContent = totalHhCount;

  // Printer view counts (exclude admin households)
  const printerHh = allHh.filter(h => h.tier !== GUEST_TIERS.ADMIN);
  const physicalCount = printerHh.filter(h => getEffectiveDeliveryType(h) === 'physical').length;
  const eviteCount = printerHh.length - physicalCount;
  const missingHonorificCount = printerHh.filter(h => h.members.some(m => !(m.honorific || '').trim())).length;

  const prBadge = document.getElementById('tab-printer-badge');
  const prAll = document.getElementById('printer-count-all');
  const prPhysical = document.getElementById('printer-count-physical');
  const prEvite = document.getElementById('printer-count-evite');
  const prMissingHon = document.getElementById('printer-count-missing-hon');

  if (prBadge) prBadge.textContent = printerHh.length;
  if (prAll) prAll.textContent = printerHh.length;
  if (prPhysical) prPhysical.textContent = physicalCount;
  if (prEvite) prEvite.textContent = eviteCount;
  if (prMissingHon) prMissingHon.textContent = missingHonorificCount;
}

async function renderHouseholdTable() {
  const tbody = document.getElementById('admin-household-table-body');
  if (!tbody) return;

  const list = await getGuestList();
  tbody.innerHTML = '';

  const households = groupGuestsByHousehold(list);

  // Column filter values
  const filterHhName = (document.getElementById('filter-hh-name')?.value || '').toLowerCase();
  const filterHhStatus = document.getElementById('filter-hh-status')?.value || '';
  const filterHhAddress = (document.getElementById('filter-hh-address')?.value || '').toLowerCase();
  const filterHhMember = (document.getElementById('filter-hh-member')?.value || '').toLowerCase();
  const filterHhContact = (document.getElementById('filter-hh-contact')?.value || '').toLowerCase();
  const filterHhTier = document.getElementById('filter-hh-tier')?.value || '';

  const filtered = households.filter(h => {
    const isCompleted = h.infoCompleted || (h.address && !!h.address.street);
    const status = isCompleted ? 'completed' : 'missing';

    // Quick filter check
    if (currentHouseholdQuickFilter === 'missing' && status !== 'missing') return false;
    if (currentHouseholdQuickFilter === 'completed' && status !== 'completed') return false;

    // Column status filter
    if (filterHhStatus && status !== filterHhStatus) return false;

    // Household name filter
    if (filterHhName && !h.household.toLowerCase().includes(filterHhName)) return false;

    // Address filter
    if (filterHhAddress) {
      const a = h.address || {};
      const fullAddr = `${a.street || ''} ${a.suite || ''} ${a.city || ''} ${a.state || ''} ${a.zip || ''}`.toLowerCase();
      if (!fullAddr.includes(filterHhAddress)) return false;
    }

    // Member filter
    if (filterHhMember) {
      const hasMember = h.members.some(m => m.name && m.name.toLowerCase().includes(filterHhMember));
      if (!hasMember) return false;
    }

    // Contact filter
    if (filterHhContact) {
      const hasContact = h.members.some(m => 
        (m.email && m.email.toLowerCase().includes(filterHhContact)) ||
        (m.mobile && normalizePhone(m.mobile).includes(normalizePhone(filterHhContact)))
      );
      if (!hasContact) return false;
    }

    // Tier filter
    if (filterHhTier && h.tier !== filterHhTier) return false;

    return true;
  });

  if (filtered.length === 0) {
    const emptyRow = document.createElement('tr');
    emptyRow.innerHTML = `<td colspan="7" style="text-align: center; padding: 2.5rem; color: var(--text-tertiary);">No households match active filters.</td>`;
    tbody.appendChild(emptyRow);
    return;
  }

  filtered.forEach(h => {
    const isCompleted = h.infoCompleted || (h.address && !!h.address.street);
    const a = h.address || {};
    const addrStr = isCompleted && a.street 
      ? `${a.street}${a.suite ? ', ' + a.suite : ''}, ${a.city || ''}, ${a.state || ''} ${a.zip || ''}`
      : '—';

    const emails = [...new Set(h.members.map(m => m.email?.trim()).filter(Boolean))];
    const phones = [...new Set(h.members.map(m => m.mobile?.trim()).filter(Boolean))];

    const tr = document.createElement('tr');

    let contactsHtml = '';
    if (emails.length === 0 && phones.length === 0) {
      contactsHtml = '<span style="color: #DC2626; font-size: 0.75rem; font-weight: 500;">No contact info on file</span>';
    } else {
      emails.forEach(e => {
        contactsHtml += `<div class="outreach-contact-item">✉ <a href="mailto:${e}" class="outreach-link">${e}</a></div>`;
      });
      phones.forEach(p => {
        contactsHtml += `<div class="outreach-contact-item">📞 <a href="tel:${normalizePhone(p)}" class="outreach-link">${p}</a></div>`;
      });
    }

    const membersHtml = h.members.map(m => `<span class="member-chip">${m.name}</span>`).join(' ');

    const statusHtml = isCompleted
      ? '<span class="status-badge-completed">✓ Completed</span>'
      : '<span class="status-badge-missing">⚠️ Missing Address</span>';

    tr.innerHTML = `
      <td><strong>${h.household}</strong></td>
      <td>${statusHtml}</td>
      <td style="font-size: 0.8rem; color: ${isCompleted ? 'var(--text-primary)' : 'var(--text-tertiary)'}; line-height: 1.4;">${addrStr}</td>
      <td>${membersHtml}</td>
      <td>${contactsHtml}</td>
      <td><span class="badge-tier ${h.tier}">${(h.tier || '').toUpperCase()}</span></td>
      <td>
        <button type="button" class="btn-table-action btn-edit-household" data-household="${h.household}">Edit Address</button>
      </td>
    `;

    tbody.appendChild(tr);
  });

  // Attach Edit Address click handlers
  tbody.querySelectorAll('.btn-edit-household').forEach(btn => {
    btn.addEventListener('click', () => {
      const hhId = btn.getAttribute('data-household');
      if (hhId) {
        showContactCollectionModal(hhId, true);
      }
    });
  });
}

function formatSingleMember(m) {
  const first = (m.firstName || '').trim();
  const last = (m.lastName || '').trim();
  const hon = (m.honorific || '').trim();
  if (first.toLowerCase() === 'guest') {
    return 'and Guest';
  }
  return [hon, first, last].filter(Boolean).join(' ') || (m.name || '').trim();
}

function getCoupleLine(m1, m2) {
  const l1 = (m1.lastName || '').trim();
  const l2 = (m2.lastName || '').trim();
  if (!l1 || !l2 || l1.toLowerCase() !== l2.toLowerCase()) return null;

  const h1 = (m1.honorific || '').trim();
  const h2 = (m2.honorific || '').trim();
  const lastName = l1;

  if (h1 === 'Dr.' && h2 === 'Dr.') {
    return `Drs. ${lastName}`;
  }

  const primaryTitles = ['Rabbi', 'Cantor', 'Dr.', 'Prof.', 'Mr.'];
  if (h1 === 'Mrs.' && primaryTitles.includes(h2)) {
    return `${h2} and Mrs. ${lastName}`;
  }
  if (h2 === 'Mrs.' && primaryTitles.includes(h1)) {
    return `${h1} and Mrs. ${lastName}`;
  }

  if ((h1 === 'Mr.' && h2 === 'Dr.') || (h1 === 'Dr.' && h2 === 'Mr.')) {
    return `Mr. and Dr. ${lastName}`;
  }

  return null;
}

function formatInvitePreview(members) {
  if (!members || members.length === 0) return '';
  if (members.length === 1) return formatSingleMember(members[0]);

  // Try to find a married couple pair in the household
  let coupleIdxA = -1;
  let coupleIdxB = -1;
  let coupleLine = null;

  for (let i = 0; i < members.length && !coupleLine; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const line = getCoupleLine(members[i], members[j]);
      if (line) {
        coupleIdxA = i;
        coupleIdxB = j;
        coupleLine = line;
        break;
      }
    }
  }

  if (!coupleLine) {
    return members.map(formatSingleMember).join('\n');
  }

  const lines = [coupleLine];
  const remaining = members.filter((_, idx) => idx !== coupleIdxA && idx !== coupleIdxB);

  if (remaining.length > 0) {
    const coupleLast = (members[coupleIdxA].lastName || '').trim().toLowerCase();
    const allSameLastOrGuest = remaining.every(m => {
      const fn = (m.firstName || '').trim().toLowerCase();
      const ln = (m.lastName || '').trim().toLowerCase();
      return fn === 'guest' || ln === coupleLast;
    });

    if (remaining.length >= 2 && allSameLastOrGuest) {
      lines.push('and Family');
    } else {
      remaining.forEach(m => lines.push(formatSingleMember(m)));
    }
  }

  return lines.join('\n');
}

async function renderPrinterTable() {
  const tbody = document.getElementById('admin-printer-table-body');
  if (!tbody) return;

  const list = await getGuestList();
  tbody.innerHTML = '';

  const households = groupGuestsByHousehold(list)
    .filter(h => h.tier !== GUEST_TIERS.ADMIN)
    .sort((a, b) => a.household.localeCompare(b.household));

  const filterHousehold = (document.getElementById('filter-pr-household')?.value || '').toLowerCase();
  const filterDelivery = document.getElementById('filter-pr-delivery')?.value || '';
  const filterMember = (document.getElementById('filter-pr-member')?.value || '').toLowerCase();
  const filterAddress = (document.getElementById('filter-pr-address')?.value || '').toLowerCase();
  const filterTier = document.getElementById('filter-pr-tier')?.value || '';

  const filtered = households.filter(h => {
    const deliveryType = getEffectiveDeliveryType(h);
    const hasMissingHonorific = h.members.some(m => !(m.honorific || '').trim());

    if (currentPrinterQuickFilter === 'physical' && deliveryType !== 'physical') return false;
    if (currentPrinterQuickFilter === 'evite' && deliveryType !== 'evite') return false;
    if (currentPrinterQuickFilter === 'missing_honorific' && !hasMissingHonorific) return false;

    if (filterDelivery && deliveryType !== filterDelivery) return false;
    if (filterHousehold && !h.household.toLowerCase().includes(filterHousehold)) return false;
    if (filterTier && h.tier !== filterTier) return false;

    if (filterMember) {
      const match = h.members.some(m =>
        (m.name && m.name.toLowerCase().includes(filterMember)) ||
        (m.honorific && m.honorific.toLowerCase().includes(filterMember))
      );
      if (!match) return false;
    }

    if (filterAddress) {
      const a = h.address || {};
      const emails = h.members.map(m => m.email || '').join(' ');
      const searchable = `${a.street || ''} ${a.suite || ''} ${a.city || ''} ${a.state || ''} ${a.zip || ''} ${a.country || ''} ${emails}`.toLowerCase();
      if (!searchable.includes(filterAddress)) return false;
    }

    return true;
  });

  if (filtered.length === 0) {
    const emptyRow = document.createElement('tr');
    emptyRow.innerHTML = `<td colspan="6" style="text-align: center; padding: 2.5rem; color: var(--text-tertiary);">No households match active printer filters.</td>`;
    tbody.appendChild(emptyRow);
    return;
  }

  filtered.forEach(h => {
    const a = h.address || {};
    const hasAddress = !!(a.street && a.street.trim());
    const effectiveType = getEffectiveDeliveryType(h);
    const autoLabel = hasAddress ? 'Auto (Physical)' : 'Auto (E-Vite)';
    const curOverride = h.inviteType || '';

    const deliveryHtml = `
      <select class="printer-invite-type-select ${effectiveType === 'physical' ? 'type-physical' : 'type-evite'}" data-household="${(h.household || '').replace(/"/g, '&quot;')}" data-has-address="${hasAddress ? '1' : '0'}" title="Override invite delivery type for ${h.household}">
        <option value="" ${curOverride === '' ? 'selected' : ''}>${autoLabel}</option>
        <option value="physical" ${curOverride === 'physical' ? 'selected' : ''}>✉️ Physical Mail</option>
        <option value="evite" ${curOverride === 'evite' ? 'selected' : ''}>📧 E-Vite Only</option>
      </select>
    `;

    let destinationHtml = '';
    if (effectiveType === 'physical') {
      if (hasAddress) {
        destinationHtml = `
          <div style="font-size: 0.8rem; line-height: 1.45;">
            <div>${a.street}${a.suite ? ', ' + a.suite : ''}</div>
            <div>${a.city || ''}${a.city && a.state ? ', ' : ''}${a.state || ''} ${a.zip || ''}</div>
            ${a.country && a.country !== 'US' ? `<div style="color: var(--text-secondary); font-size: 0.72rem;">${a.country}</div>` : ''}
          </div>
        `;
      } else {
        destinationHtml = '<span style="color: #DC2626; font-size: 0.75rem; font-weight: 500;">⚠️ Physical selected, but no street address</span>';
      }
    } else {
      const emails = [...new Set(h.members.map(m => m.email?.trim()).filter(Boolean))];
      const phones = [...new Set(h.members.map(m => m.mobile?.trim()).filter(Boolean))];
      if (emails.length > 0) {
        destinationHtml = emails.map(e => `<div class="outreach-contact-item">✉ ${e}</div>`).join('');
      } else if (phones.length > 0) {
        destinationHtml = phones.map(p => `<div class="outreach-contact-item">📞 ${p}</div>`).join('');
      } else {
        destinationHtml = '<span style="color: #DC2626; font-size: 0.75rem;">No address or email on file</span>';
      }
      if (hasAddress) {
        destinationHtml += `<div style="color: var(--text-tertiary); font-size: 0.7rem; margin-top: 0.25rem;">Address on file: ${a.street}, ${a.city || ''} ${a.state || ''}</div>`;
      }
    }

    const membersHtml = h.members.map(m => {
      const hon = (m.honorific || '').trim();
      return `
        <div class="printer-member-row">
          <select class="printer-honorific-select ${hon ? '' : 'missing'}" data-guest-id="${m.id}" data-first="${(m.firstName || '').replace(/"/g, '&quot;')}" data-last="${(m.lastName || '').replace(/"/g, '&quot;')}" data-name="${(m.name || '').replace(/"/g, '&quot;')}" title="Select honorific for ${m.name}">
            ${buildHonorificOptionsHtml(hon)}
          </select>
          <span class="printer-member-name">${m.name}</span>
        </div>
      `;
    }).join('');

    const previewHtml = `<span class="printer-preview-text" data-household="${h.household}" style="font-size: 0.8rem; color: var(--text-primary); white-space: pre-line; line-height: 1.45;">${formatInvitePreview(h.members)}</span>`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${h.household}</strong></td>
      <td>${deliveryHtml}</td>
      <td>${membersHtml}</td>
      <td>${destinationHtml}</td>
      <td>${previewHtml}</td>
      <td><span class="badge-tier ${h.tier}">${(h.tier || '').toUpperCase()}</span></td>
    `;

    tbody.appendChild(tr);
  });

  // Attach instant auto-save listeners to honorific dropdowns
  tbody.querySelectorAll('.printer-honorific-select').forEach(selectEl => {
    selectEl.addEventListener('change', async (e) => {
      const guestId = parseInt(e.target.getAttribute('data-guest-id'), 10);
      const newHonorific = e.target.value;
      const res = await updateGuestById(guestId, { honorific: newHonorific });

      if (res.success) {
        e.target.classList.remove('missing');
        e.target.classList.add('saved');
        setTimeout(() => {
          e.target.classList.remove('saved');
          if (!newHonorific) e.target.classList.add('missing');
        }, 1000);

        // Update preview text in the same row immediately using full formatting rules
        const row = e.target.closest('tr');
        const previewEl = row?.querySelector('.printer-preview-text');
        if (previewEl) {
          const rowSelects = row.querySelectorAll('.printer-honorific-select');
          const updatedMembers = Array.from(rowSelects).map(sel => ({
            honorific: sel.value.trim(),
            firstName: sel.getAttribute('data-first') || '',
            lastName: sel.getAttribute('data-last') || '',
            name: sel.getAttribute('data-name') || ''
          }));
          previewEl.textContent = formatInvitePreview(updatedMembers);
        }

        await renderAdminStats();
        showToast('HONORIFIC SAVED');
      } else {
        showToast(`ERROR: ${(res.message || 'FAILED TO SAVE').toUpperCase()}`);
      }
    });
  });

  // Attach instant auto-save listeners to invite type dropdowns
  tbody.querySelectorAll('.printer-invite-type-select').forEach(selectEl => {
    selectEl.addEventListener('change', async (e) => {
      const hhId = e.target.getAttribute('data-household');
      const newType = e.target.value;
      const res = await updateHouseholdInviteType(hhId, newType);
      if (res.success) {
        await renderAdminStats();
        await renderPrinterTable();
        showToast('INVITE TYPE SAVED');
      } else {
        showToast(`ERROR: ${(res.message || 'FAILED TO SAVE').toUpperCase()}`);
      }
    });
  });
}

function formatPrinterAddress(a) {
  if (!a || !a.street || !a.street.trim()) return 'Evite';
  const line1 = `${a.street.trim()}${a.suite && a.suite.trim() ? ', ' + a.suite.trim() : ''}`;
  const line2 = `${a.city ? a.city.trim() + ', ' : ''}${a.state ? a.state.trim() + ' ' : ''}${a.zip ? a.zip.trim() : ''}`.trim();
  const lines = [line1, line2].filter(Boolean);
  if (a.country && a.country.trim() && a.country.trim().toUpperCase() !== 'US') {
    lines.push(a.country.trim());
  }
  return lines.join('\n');
}

async function exportPrinterCSV() {
  const list = await getGuestList();
  const households = groupGuestsByHousehold(list)
    .filter(h => h.tier !== GUEST_TIERS.ADMIN)
    .sort((a, b) => a.household.localeCompare(b.household));

  let csv = 'No.,Name,Address,Delivery_Type,Weekend,Amount,Phone_Email,Household,Street,Suite,City,State,Zip,Country\n';

  households.forEach((h, idx) => {
    const a = h.address || {};
    const effectiveType = getEffectiveDeliveryType(h);
    const deliveryType = effectiveType === 'physical' ? 'Physical Mail' : 'Evite';
    const inviteName = formatInvitePreview(h.members);
    const formattedAddr = effectiveType === 'physical' ? formatPrinterAddress(a) : 'Evite';
    const weekendFlag = h.tier === GUEST_TIERS.WEEKEND ? 'Y' : '';
    const contacts = [
      ...new Set([
        ...h.members.map(m => m.mobile?.trim()).filter(Boolean),
        ...h.members.map(m => m.email?.trim()).filter(Boolean)
      ])
    ].join('; ');

    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    csv += [
      idx + 1,
      esc(inviteName),
      esc(formattedAddr),
      esc(deliveryType),
      esc(weekendFlag),
      h.members.length,
      esc(contacts),
      esc(h.household),
      esc(a.street || ''),
      esc(a.suite || ''),
      esc(a.city || ''),
      esc(a.state || ''),
      esc(a.zip || ''),
      esc(a.country || 'US')
    ].join(',') + '\n';
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', `Hannah_Ethan_Printer_List_${new Date().toISOString().slice(0,10)}.csv`);
  a.click();
  showToast('EXPORTED PRINTER INVITATION CSV');
}

async function renderAdminTable() {
  const tbody = document.getElementById('admin-guest-table-body');
  if (!tbody) return;

  const list = await getGuestList();
  const rsvps = await getRsvpList();
  tbody.innerHTML = '';

  // Get active filter values
  const filterHousehold = (document.getElementById('filter-household')?.value || '').toLowerCase();
  const filterHonorific = (document.getElementById('filter-honorific')?.value || '').toLowerCase();
  const filterName = (document.getElementById('filter-name')?.value || '').toLowerCase();
  const filterEmail = (document.getElementById('filter-email')?.value || '').toLowerCase();
  const filterMobile = (document.getElementById('filter-mobile')?.value || '').toLowerCase();
  const filterAddress = (document.getElementById('filter-address')?.value || '').toLowerCase();
  const filterTier = document.getElementById('filter-tier')?.value || '';
  const filterRegistry = document.getElementById('filter-registry')?.value || '';
  const filterRsvp = document.getElementById('filter-rsvp')?.value || '';
  const filterCompleted = document.getElementById('filter-completed')?.value || '';
  const filterAddedBy = (document.getElementById('filter-addedby')?.value || '').toLowerCase();
  const filterAddedAt = (document.getElementById('filter-addedat')?.value || '').toLowerCase();

  const filteredList = list.filter(guest => {
    if (filterHousehold && !guest.household?.toLowerCase().includes(filterHousehold)) return false;
    if (filterHonorific && !(guest.honorific || '').toLowerCase().includes(filterHonorific)) return false;
    if (filterName && !guest.name?.toLowerCase().includes(filterName)) return false;
    if (filterEmail && !guest.email?.toLowerCase().includes(filterEmail)) return false;
    if (filterMobile && !normalizePhone(guest.mobile).includes(normalizePhone(filterMobile))) return false;
    
    if (filterAddress) {
      const a = guest.address || {};
      const fullAddr = `${a.street} ${a.suite} ${a.city} ${a.state} ${a.zip} ${a.country}`.toLowerCase();
      if (!fullAddr.includes(filterAddress)) return false;
    }
    
    if (filterTier && guest.tier !== filterTier) return false;
    
    if (filterRegistry) {
      const allowed = guest.giftRegistry ? 'yes' : 'no';
      if (allowed !== filterRegistry) return false;
    }
    
    const rsvpMatch = rsvps.find(r => 
      (guest.email && r.email && r.email.toLowerCase() === guest.email.toLowerCase()) || 
      (guest.name && r.name && r.name.toLowerCase() === guest.name.toLowerCase())
    );
    const rsvpStatus = rsvpMatch ? rsvpMatch.attendance : 'pending';
    if (filterRsvp && rsvpStatus !== filterRsvp) return false;
    
    const completed = guest.infoCompleted ? 'yes' : 'no';
    if (filterCompleted && completed !== filterCompleted) return false;

    if (filterAddedBy && !guest.addedBy?.toLowerCase().includes(filterAddedBy)) return false;

    if (filterAddedAt) {
      const dateStr = guest.addedAt ? new Date(guest.addedAt).toLocaleString().toLowerCase() : '';
      if (!dateStr.includes(filterAddedAt)) return false;
    }
    
    return true;
  });

  filteredList.forEach(guest => {
    const guestIdentifier = guest.email || guest.mobile || guest.name;
    const isEditing = (editingIdentifier === guestIdentifier);

    // Try to match RSVP by email first, fallback to name
    const rsvpMatch = rsvps.find(r => 
      (guest.email && r.email && r.email.toLowerCase() === guest.email.toLowerCase()) || 
      (guest.name && r.name && r.name.toLowerCase() === guest.name.toLowerCase())
    );

    let addrStr = '—';
    if (guest.address && guest.address.street) {
      const a = guest.address;
      addrStr = `${a.street}${a.suite ? ', ' + a.suite : ''}, ${a.city}, ${a.state} ${a.zip} (${a.country})`;
    }

    const tr = document.createElement('tr');

    if (isEditing) {
      // Build comma-separated address value for easy inline editing
      let addrInputVal = '';
      if (guest.address && guest.address.street) {
        const a = guest.address;
        addrInputVal = [a.street || '', a.suite || '', a.city || '', a.state || '', a.zip || '', a.country || 'US'].filter(Boolean).join(', ');
      }

      tr.innerHTML = `
        <td><input type="text" class="lookup-input grid-edit-household" value="${guest.household || ''}" style="width: 100px; text-align: left; padding: 4px; font-size: 0.8rem;"></td>
        <td>
          <select class="lookup-input grid-edit-honorific" style="width: 75px; height: 32px; padding: 4px; font-size: 0.8rem;">
            ${buildHonorificOptionsHtml(guest.honorific)}
          </select>
        </td>
        <td>
          <input type="text" class="lookup-input grid-edit-first" value="${guest.firstName || ''}" placeholder="First" style="width: 70px; text-align: left; padding: 4px; font-size: 0.8rem; display: inline-block; margin-bottom: 2px;">
          <input type="text" class="lookup-input grid-edit-last" value="${guest.lastName || ''}" placeholder="Last" style="width: 70px; text-align: left; padding: 4px; font-size: 0.8rem; display: inline-block;">
        </td>
        <td><input type="email" class="lookup-input grid-edit-email" value="${guest.email || ''}" style="width: 130px; text-align: left; padding: 4px; font-size: 0.8rem;"></td>
        <td><input type="text" class="lookup-input grid-edit-mobile" value="${guest.mobile || ''}" style="width: 100px; text-align: left; padding: 4px; font-size: 0.8rem;"></td>
        <td><input type="text" class="lookup-input grid-edit-address" value="${addrInputVal}" placeholder="Street, Suite, City, State, Zip, Country" style="width: 180px; text-align: left; padding: 4px; font-size: 0.75rem;"></td>
        <td>
          <select class="lookup-input grid-edit-tier" style="width: 100px; height: 32px; padding: 4px; font-size: 0.8rem;">
            <option value="weekend" ${guest.tier === 'weekend' ? 'selected' : ''}>WEEKEND</option>
            <option value="wedding_only" ${guest.tier === 'wedding_only' ? 'selected' : ''}>WEDDING_ONLY</option>
            <option value="admin" ${guest.tier === 'admin' ? 'selected' : ''}>ADMIN</option>
          </select>
        </td>
        <td>
          <select class="lookup-input grid-edit-registry" style="width: 70px; height: 32px; padding: 4px; font-size: 0.8rem;">
            <option value="yes" ${guest.giftRegistry ? 'selected' : ''}>YES</option>
            <option value="no" ${!guest.giftRegistry ? 'selected' : ''}>NO</option>
          </select>
        </td>
        <td>${rsvpMatch ? (rsvpMatch.attendance === 'accept' ? 'ACCEPTED' : 'DECLINED') : 'PENDING'}</td>
        <td>${guest.infoCompleted ? '✓' : '—'}</td>
        <td style="font-size: 0.75rem;">${guest.addedBy || 'system'}</td>
        <td style="font-size: 0.75rem;">${guest.addedAt ? new Date(guest.addedAt).toLocaleString() : '—'}</td>
        <td>
          <button class="btn-table-action save" data-identifier="${guestIdentifier}" style="margin-bottom: 2px;">Save</button>
          <button class="btn-table-action cancel" style="color: var(--text-secondary);">Cancel</button>
        </td>
      `;
    } else {
      tr.innerHTML = `
        <td><strong>${guest.household || '—'}</strong></td>
        <td>${guest.honorific || '—'}</td>
        <td><strong>${guest.name}</strong></td>
        <td>${guest.email || '—'}</td>
        <td>${guest.mobile || '—'}</td>
        <td style="font-size: 0.75rem; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${addrStr}">${addrStr}</td>
        <td><span class="badge-tier ${guest.tier || 'weekend'}">${(guest.tier || '').toUpperCase()}</span></td>
        <td><span style="font-size: 0.8rem; font-weight: 500; color: ${guest.giftRegistry ? 'green' : 'red'};">${guest.giftRegistry ? 'YES' : 'NO'}</span></td>
        <td>${rsvpMatch ? (rsvpMatch.attendance === 'accept' ? 'ACCEPTED' : 'DECLINED') : 'PENDING'}</td>
        <td>${guest.infoCompleted ? '✓' : '—'}</td>
        <td style="font-size: 0.75rem;">${guest.addedBy || 'system'}</td>
        <td style="font-size: 0.75rem;">${guest.addedAt ? new Date(guest.addedAt).toLocaleString() : '—'}</td>
        <td>
          <button class="btn-table-action edit" data-identifier="${guestIdentifier}">Edit</button>
          <button class="btn-table-action delete" data-identifier="${guestIdentifier}">Delete</button>
        </td>
      `;
    }

    tbody.appendChild(tr);
  });

  // Attach Edit action listeners
  document.querySelectorAll('.btn-table-action.edit').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      editingIdentifier = e.target.getAttribute('data-identifier');
      await renderAdminTable();
    });
  });

  // Attach Cancel action listeners
  document.querySelectorAll('.btn-table-action.cancel').forEach(btn => {
    btn.addEventListener('click', async () => {
      editingIdentifier = null;
      await renderAdminTable();
    });
  });

  // Attach Save action listeners
  document.querySelectorAll('.btn-table-action.save').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const identifier = e.target.getAttribute('data-identifier');
      const row = e.target.closest('tr');

      const household = row.querySelector('.grid-edit-household').value.trim();
      const honorific = row.querySelector('.grid-edit-honorific').value;
      const firstName = row.querySelector('.grid-edit-first').value.trim();
      const lastName = row.querySelector('.grid-edit-last').value.trim();
      const email = row.querySelector('.grid-edit-email').value.trim();
      const mobile = row.querySelector('.grid-edit-mobile').value.trim();
      const tier = row.querySelector('.grid-edit-tier').value;
      const registryVal = row.querySelector('.grid-edit-registry').value;
      const addrStr = row.querySelector('.grid-edit-address').value.trim();

      if (!firstName || !lastName || !household) {
        showToast('ERROR: HOUSEHOLD, FIRST AND LAST NAMES ARE REQUIRED');
        return;
      }

      // Parse address: Street, Suite, City, State, Zip, Country
      let address = { street: '', suite: '', city: '', state: '', zip: '', country: 'US' };
      if (addrStr) {
        const parts = addrStr.split(',').map(p => p.trim());
        address = {
          street: parts[0] || '',
          suite: parts[1] || '',
          city: parts[2] || '',
          state: parts[3] || '',
          zip: parts[4] || '',
          country: parts[5] || 'US'
        };
      }

      const updatedData = {
        household,
        honorific,
        firstName,
        lastName,
        email,
        mobile,
        tier,
        address,
        giftRegistry: (registryVal === 'yes')
      };

      const res = await updateGuestDirectly(identifier, updatedData);
      if (res.success) {
        showToast('GUEST INFORMATION UPDATED');
        editingIdentifier = null;
        await renderAdminStats();
        await renderHouseholdTable();
        await renderPrinterTable();
        await renderAdminTable();
      } else {
        showToast(`ERROR: ${res.message.toUpperCase()}`);
      }
    });
  });

  // Attach Delete action listeners
  document.querySelectorAll('.btn-table-action.delete').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const identifier = e.target.getAttribute('data-identifier');
      if (confirm(`Remove ${identifier} from guest database?`)) {
        await deleteGuest(identifier);
        await renderAdminStats();
        await renderAdminTable();
        showToast(`DELETED GUEST: ${identifier}`);
      }
    });
  });
}

async function exportGuestListCSV() {
  const list = await getGuestList();
  const rsvps = await getRsvpList();

  let csv = 'Household,Honorific,First_Name,Last_Name,Email,Mobile,Street,Suite,City,State,Zip,Country,Tier,Gift_Registry,Note,RSVP_Status,Meal_Selection,Dietary_Notes,Added_By,Added_At\n';

  list.forEach(g => {
    const r = rsvps.find(item => 
      (g.email && item.email.toLowerCase() === g.email.toLowerCase()) || 
      (item.name.toLowerCase() === g.name.toLowerCase())
    );
    const rsvpStatus = r ? r.attendance : 'PENDING';
    const meal = r ? r.meal : 'N/A';
    const dietary = r ? `"${(r.dietary || '').replace(/"/g, '""')}"` : 'N/A';
    const street = g.address ? `"${(g.address.street || '').replace(/"/g, '""')}"` : '""';
    const suite = g.address ? `"${(g.address.suite || '').replace(/"/g, '""')}"` : '""';
    const city = g.address ? `"${(g.address.city || '').replace(/"/g, '""')}"` : '""';
    const state = g.address ? `"${(g.address.state || '').replace(/"/g, '""')}"` : '""';
    const zip = g.address ? `"${(g.address.zip || '').replace(/"/g, '""')}"` : '""';
    const country = g.address ? `"${(g.address.country || '').replace(/"/g, '""')}"` : '""';

    csv += `"${g.household || ''}","${g.honorific || ''}","${g.firstName || ''}","${g.lastName || ''}","${g.email || ''}","${g.mobile || ''}",${street},${suite},${city},${state},${zip},${country},"${g.tier}","${g.giftRegistry ? 'Yes' : 'No'}","${g.note || ''}","${rsvpStatus}","${meal}",${dietary},"${g.addedBy || 'system'}","${g.addedAt || ''}"\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', `Hannah_Ethan_Wedding_GuestList_${new Date().toISOString().slice(0,10)}.csv`);
  a.click();
  showToast('EXPORTED GUEST LIST CSV');
}

async function exportHouseholdsCSV() {
  const list = await getGuestList();
  const householdsMap = {};
  list.forEach(g => {
    const hhKey = g.household || 'Unassigned';
    if (!householdsMap[hhKey]) {
      householdsMap[hhKey] = {
        household: hhKey,
        tier: g.tier,
        address: g.address || {},
        infoCompleted: false,
        members: []
      };
    }
    householdsMap[hhKey].members.push(g);
    if (g.infoCompleted) householdsMap[hhKey].infoCompleted = true;
    if (g.address && g.address.street && !householdsMap[hhKey].address.street) {
      householdsMap[hhKey].address = g.address;
    }
    if (g.tier === GUEST_TIERS.ADMIN) householdsMap[hhKey].tier = GUEST_TIERS.ADMIN;
    else if (g.tier === GUEST_TIERS.WEEKEND && householdsMap[hhKey].tier !== GUEST_TIERS.ADMIN) householdsMap[hhKey].tier = GUEST_TIERS.WEEKEND;
  });

  const households = Object.values(householdsMap);

  let csv = 'Household,Status,Members_Count,Members,Emails,Phones,Street,Suite,City,State,Zip,Country,Tier\n';

  households.forEach(h => {
    const isCompleted = h.infoCompleted || (h.address && !!h.address.street);
    const status = isCompleted ? 'Completed' : 'Missing Address';
    const memberNames = h.members.map(m => m.name).join('; ');
    const emails = [...new Set(h.members.map(m => m.email?.trim()).filter(Boolean))].join('; ');
    const phones = [...new Set(h.members.map(m => m.mobile?.trim()).filter(Boolean))].join('; ');
    const a = h.address || {};

    const street = `"${(a.street || '').replace(/"/g, '""')}"`;
    const suite = `"${(a.suite || '').replace(/"/g, '""')}"`;
    const city = `"${(a.city || '').replace(/"/g, '""')}"`;
    const state = `"${(a.state || '').replace(/"/g, '""')}"`;
    const zip = `"${(a.zip || '').replace(/"/g, '""')}"`;
    const country = `"${(a.country || 'US').replace(/"/g, '""')}"`;

    csv += `"${(h.household || '').replace(/"/g, '""')}","${status}",${h.members.length},"${memberNames.replace(/"/g, '""')}","${emails.replace(/"/g, '""')}","${phones.replace(/"/g, '""')}",${street},${suite},${city},${state},${zip},${country},"${h.tier}"\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', `Hannah_Ethan_Households_Outreach_${new Date().toISOString().slice(0,10)}.csv`);
  a.click();
  showToast('EXPORTED HOUSEHOLDS OUTREACH CSV');
}

/* ==========================================================================
   7. TOAST NOTIFICATION
   ========================================================================== */

function showToast(message) {
  let toast = document.getElementById('toast-notification');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast-notification';
    toast.className = 'toast-notification';
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add('show');

  setTimeout(() => {
    toast.classList.remove('show');
  }, 4500);
}

/* ==========================================================================
   8. BLOCKING HOUSEHOLD CONTACT DETAILS MODAL
   ========================================================================== */

function checkContactInfoModal() {
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  const isGatekeeperPage = (currentPath === 'index.html' || currentPath === '');
  const isAdminPage = (currentPath === 'admin.html');

  if (currentGuestState.authenticated && !currentGuestState.infoCompleted && currentGuestState.tier !== GUEST_TIERS.ADMIN && !isGatekeeperPage && !isAdminPage) {
    showContactCollectionModal();
  }
}

async function showContactCollectionModal(explicitHouseholdId = null, isAdminEdit = false) {
  // Prevent double rendering
  if (document.getElementById('contact-collection-modal')) return;

  const list = await getGuestList();
  const householdId = explicitHouseholdId || currentGuestState.household;
  const members = list.filter(g => g.household && g.household === householdId);
  
  if (members.length === 0) return; // safety check

  const defaultAddress = members[0].address || { street: '', suite: '', city: '', state: '', zip: '', country: 'US' };

  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'contact-modal-overlay active';
  overlay.id = 'contact-collection-modal';

  // Create modal window
  const windowEl = document.createElement('div');
  windowEl.className = 'contact-modal-window';

  // Modal header
  let headerHtml = '';
  if (isAdminEdit) {
    headerHtml = `
      <div class="contact-modal-header" style="position: relative;">
        <button type="button" class="contact-modal-close" id="modal-close-btn" title="Close Window">&times;</button>
        <div class="contact-modal-title">Edit Household: ${householdId}</div>
        <p class="contact-modal-subtitle">
          Update mailing address and contact info for all members of this household.
        </p>
      </div>
    `;
  } else {
    headerHtml = `
      <div class="contact-modal-header">
        <div class="contact-modal-title">Confirm Contact Details</div>
        <p class="contact-modal-subtitle">
          Please verify your mailing address and the contact info for each member of your household to help us coordinate invitations and wedding updates.
        </p>
      </div>
    `;
  }

  // Build tabs header and panels
  let tabsHeaderHtml = '<div class="household-tabs-nav">';
  let panelsHtml = '<div class="household-tabs-content">';

  members.forEach((member, index) => {
    const isActive = index === 0 ? 'active' : '';
    const displayName = member.firstName || member.name.split(' ')[0] || `Guest ${index + 1}`;
    
    tabsHeaderHtml += `
      <button type="button" class="household-tab-btn ${isActive}" data-member-idx="${index}">
        ${displayName}
      </button>
    `;

    // Parse phone and country code from database
    let phoneVal = member.mobile || '';
    let selectedCountry = '1';
    
    if (phoneVal.startsWith('+')) {
      const parts = phoneVal.split(' ');
      if (parts.length > 1) {
        selectedCountry = parts[0].replace('+', '');
        phoneVal = parts.slice(1).join(' ');
      }
    }

    panelsHtml += `
      <div class="household-tab-panel ${isActive}" id="member-panel-${index}">
        <div class="form-grid-member">
          <div class="form-group">
            <label>First Name</label>
            <input type="text" class="lookup-input member-first-name" data-idx="${index}" value="${member.firstName || ''}" required style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Last Name</label>
            <input type="text" class="lookup-input member-last-name" data-idx="${index}" value="${member.lastName || ''}" required style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Email Address</label>
            <input type="email" class="lookup-input member-email" data-idx="${index}" value="${member.email || ''}" placeholder="email@domain.com" style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Mobile Phone</label>
            <div class="phone-input-combo">
              <select class="phone-country-select member-phone-country" data-idx="${index}">
                <option value="1" ${selectedCountry === '1' ? 'selected' : ''}>US (+1)</option>
                <option value="44" ${selectedCountry === '44' ? 'selected' : ''}>UK (+44)</option>
                <option value="972" ${selectedCountry === '972' ? 'selected' : ''}>IL (+972)</option>
                <option value="33" ${selectedCountry === '33' ? 'selected' : ''}>FR (+33)</option>
                <option value="39" ${selectedCountry === '39' ? 'selected' : ''}>IT (+39)</option>
                <option value="1-CA" ${selectedCountry === '1-CA' ? 'selected' : ''}>CA (+1)</option>
                <option value="other" ${selectedCountry === 'other' ? 'selected' : ''}>Other</option>
              </select>
              <input type="text" class="lookup-input member-mobile-input" data-idx="${index}" value="${phoneVal}" placeholder="(555) 555-5555" style="text-align: left;">
            </div>
          </div>
        </div>
      </div>
    `;
  });

  tabsHeaderHtml += '</div>';
  panelsHtml += '</div>';

  // Assemble full body HTML
  let bodyHtml = `
    <form id="contact-collection-form">
      <div class="contact-modal-body">
        <h4 class="contact-modal-section-title">Mailing Address</h4>
        
        <div class="form-grid-address">
          <div class="form-group full-width">
            <label>Street Address</label>
            <input type="text" id="modal-addr-street" class="lookup-input" value="${defaultAddress.street || ''}" placeholder="123 Orchard Road" required style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Apt / Suite</label>
            <input type="text" id="modal-addr-suite" class="lookup-input" value="${defaultAddress.suite || ''}" placeholder="Apt 4B" style="text-align: left;">
          </div>
          <div class="form-group">
            <label>City</label>
            <input type="text" id="modal-addr-city" class="lookup-input" value="${defaultAddress.city || ''}" placeholder="Miami" required style="text-align: left;">
          </div>
        </div>

        <div class="form-grid-address-3col">
          <div class="form-group">
            <label>State / Province</label>
            <input type="text" id="modal-addr-state" class="lookup-input" value="${defaultAddress.state || ''}" placeholder="FL" required style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Zip / Postal Code</label>
            <input type="text" id="modal-addr-zip" class="lookup-input" value="${defaultAddress.zip || ''}" placeholder="33134" required style="text-align: left;">
          </div>
          <div class="form-group">
            <label>Country</label>
            <select id="modal-addr-country" class="phone-country-select" style="width: 100%; height: 42px;">
              <option value="US" ${defaultAddress.country === 'US' ? 'selected' : ''}>United States</option>
              <option value="CA" ${defaultAddress.country === 'CA' ? 'selected' : ''}>Canada</option>
              <option value="GB" ${defaultAddress.country === 'GB' ? 'selected' : ''}>United Kingdom</option>
              <option value="IL" ${defaultAddress.country === 'IL' ? 'selected' : ''}>Israel</option>
              <option value="FR" ${defaultAddress.country === 'FR' ? 'selected' : ''}>France</option>
              <option value="IT" ${defaultAddress.country === 'IT' ? 'selected' : ''}>Italy</option>
              <option value="Other" ${defaultAddress.country === 'Other' ? 'selected' : ''}>Other</option>
            </select>
          </div>
        </div>

        <h4 class="contact-modal-section-title">Guests</h4>
        ${tabsHeaderHtml}
        ${panelsHtml}
      </div>

      <div class="contact-modal-footer">
        <button type="submit" class="contact-modal-submit-btn">Save & Continue</button>
      </div>
    </form>
  `;

  windowEl.innerHTML = headerHtml + bodyHtml;
  overlay.appendChild(windowEl);
  document.body.appendChild(overlay);

  // Close handlers for admin editing
  if (isAdminEdit) {
    const closeBtn = windowEl.querySelector('#modal-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        overlay.remove();
        document.body.style.overflow = '';
      });
    }
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.remove();
        document.body.style.overflow = '';
      }
    });
  }

  // Disable background scrolling
  document.body.style.overflow = 'hidden';

  // Attach tab row switchers
  const tabBtns = windowEl.querySelectorAll('.household-tab-btn');
  const panels = windowEl.querySelectorAll('.household-tab-panel');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.getAttribute('data-member-idx');
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      panels.forEach(p => p.classList.remove('active'));
      windowEl.querySelector(`#member-panel-${idx}`).classList.add('active');
    });
  });

  // Attach formatting handlers to inputs
  const mobileInputs = windowEl.querySelectorAll('.member-mobile-input');
  mobileInputs.forEach(input => {
    const idx = input.getAttribute('data-idx');
    const countrySelect = windowEl.querySelector(`.member-phone-country[data-idx="${idx}"]`);

    function applyFormat() {
      if (countrySelect.value === '1' || countrySelect.value === '1-CA') {
        let val = input.value.replace(/[^\d]/g, '');
        if (val.length > 10) val = val.slice(0, 10);
        if (val.length > 6) {
          input.value = `(${val.slice(0, 3)}) ${val.slice(3, 6)}-${val.slice(6)}`;
        } else if (val.length > 3) {
          input.value = `(${val.slice(0, 3)}) ${val.slice(3)}`;
        } else {
          input.value = val;
        }
      }
    }

    input.addEventListener('input', applyFormat);
    countrySelect.addEventListener('change', applyFormat);
    applyFormat();
  });

  // Handle Form Submission
  const form = windowEl.querySelector('#contact-collection-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const address = {
      street: document.getElementById('modal-addr-street').value.trim(),
      suite: document.getElementById('modal-addr-suite').value.trim(),
      city: document.getElementById('modal-addr-city').value.trim(),
      state: document.getElementById('modal-addr-state').value.trim(),
      zip: document.getElementById('modal-addr-zip').value.trim(),
      country: document.getElementById('modal-addr-country').value
    };

    const updatedMembers = [];
    let validationPassed = true;

    members.forEach((member, index) => {
      const fNameInput = windowEl.querySelector(`.member-first-name[data-idx="${index}"]`);
      const lNameInput = windowEl.querySelector(`.member-last-name[data-idx="${index}"]`);
      const emailInput = windowEl.querySelector(`.member-email[data-idx="${index}"]`);
      const mobileInput = windowEl.querySelector(`.member-mobile-input[data-idx="${index}"]`);
      const countrySelect = windowEl.querySelector(`.member-phone-country[data-idx="${index}"]`);

      const fName = fNameInput.value.trim();
      const lName = lNameInput.value.trim();
      const email = emailInput.value.trim();
      const mobileRaw = mobileInput.value.trim();
      const countryCode = countrySelect.value;

      if (!fName || !lName) {
        validationPassed = false;
        fNameInput.style.borderColor = 'red';
        lNameInput.style.borderColor = 'red';
      } else {
        fNameInput.style.borderColor = '';
        lNameInput.style.borderColor = '';
      }

      let mobile = mobileRaw;
      if (mobileRaw && countryCode !== 'other') {
        const cleanCode = countryCode.split('-')[0];
        mobile = `+${cleanCode} ${mobileRaw}`;
      }

      updatedMembers.push({
        id: member.id,
        firstName: fName,
        lastName: lName,
        email: email,
        mobile: mobile
      });
    });

    if (!validationPassed) {
      showToast('ERROR: PLEASE COMPLETE ALL NAMES');
      return;
    }

    const updated = await updateHouseholdInfo(householdId, address, updatedMembers);

    overlay.remove();
    document.body.style.overflow = '';

    if (isAdminEdit) {
      showToast('HOUSEHOLD CONTACT DETAILS UPDATED');
      await renderAdminStats();
      await renderHouseholdTable();
      await renderAdminTable();
      return;
    }

    // Update current guest state
    currentGuestState.infoCompleted = true;
    currentGuestState.address = address;

    // Refresh currently logged-in guest session values from updated records
    const activeMatch = updated.find(m => {
      if (currentGuestState.email && m.email.toLowerCase() === currentGuestState.email.toLowerCase()) return true;
      if (currentGuestState.mobile && normalizePhone(m.mobile) === normalizePhone(currentGuestState.mobile)) return true;
      return false;
    }) || updated[0];

    currentGuestState.firstName = activeMatch.firstName;
    currentGuestState.lastName = activeMatch.lastName;
    currentGuestState.name = activeMatch.name;
    currentGuestState.email = activeMatch.email;
    currentGuestState.mobile = activeMatch.mobile;

    saveGuestSession();

    showToast('THANK YOU — CONTACT INFORMATION VERIFIED');
    setTimeout(() => {
      window.location.reload();
    }, 1000);
  });
}
