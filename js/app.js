import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, OWNER_EMAIL } from './config.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  session: null,
  profile: null,
  business: null,
  clients: [],
  catalog: [],
  documents: [],
  isSignup: false,
  logoDraft: undefined,
  page: 'dashboard'
};

const PAGE_TITLES = {
  dashboard: ['Business overview', 'Dashboard'],
  documents: ['Billing documents', 'Invoices & receipts'],
  clients: ['Customer records', 'Clients'],
  catalog: ['Reusable items', 'Products & services'],
  settings: ['Your brand', 'Business settings'],
  admin: ['Platform owner', 'Owner admin']
};

const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

const attr = (value = '') => esc(value).replaceAll('`', '&#096;');

const money = (value) => {
  const currency = state.business?.currency || 'USD';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(value || 0));
  } catch {
    return `$${Number(value || 0).toFixed(2)}`;
  }
};

const shortDate = (value) => value
  ? new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : '—';

const shortDateTime = (value) => value
  ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  : '';

const todayISO = () => new Date().toISOString().slice(0, 10);

const addDaysISO = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  window.clearTimeout(window.__toastTimer);
  window.__toastTimer = window.setTimeout(() => element.classList.remove('show'), 2800);
}

function setButtonBusy(button, busy, busyText = 'Saving...') {
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function showAuth() {
  $('#bootScreen').hidden = true;
  $('#appView').hidden = true;
  $('#authView').hidden = false;
}

function showApp() {
  $('#bootScreen').hidden = true;
  $('#authView').hidden = true;
  $('#appView').hidden = false;
}

async function boot() {
  bindAuth();
  const { data: { session }, error } = await sb.auth.getSession();
  if (error) {
    toast(error.message);
    showAuth();
  } else if (session) {
    await enterApp(session);
  } else {
    showAuth();
  }

  sb.auth.onAuthStateChange(async (_event, session) => {
    if (session && session.access_token !== state.session?.access_token) {
      await enterApp(session);
    } else if (!session) {
      state.session = null;
      state.profile = null;
      state.business = null;
      showAuth();
    }
  });
}

async function enterApp(session) {
  try {
    state.session = session;
    $('#bootScreen').hidden = false;
    $('#authView').hidden = true;
    $('#appView').hidden = true;
    await loadBase();
    bindApp();
    renderAll();
    showApp();
  } catch (error) {
    console.error(error);
    toast(error.message || 'Unable to load your account.');
    showAuth();
  }
}

async function loadBase() {
  const uid = state.session.user.id;

  const [{ data: profile, error: profileError }, { data: business, error: businessError }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
    sb.from('businesses').select('*').eq('owner_id', uid).maybeSingle()
  ]);

  if (profileError) throw profileError;
  if (businessError) throw businessError;
  if (!business) throw new Error('Your business profile was not created. Please sign out and register again.');

  state.profile = profile;
  state.business = business;

  const businessId = business.id;
  const [
    { data: clients, error: clientsError },
    { data: catalog, error: catalogError },
    { data: documents, error: documentsError }
  ] = await Promise.all([
    sb.from('clients').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
    sb.from('catalog_items').select('*').eq('business_id', businessId).order('created_at', { ascending: false }),
    sb.from('documents').select('*').eq('business_id', businessId).order('created_at', { ascending: false })
  ]);

  if (clientsError) throw clientsError;
  if (catalogError) throw catalogError;
  if (documentsError) throw documentsError;

  state.clients = clients || [];
  state.catalog = catalog || [];
  state.documents = documents || [];

  try {
    await sb.rpc('touch_my_session');
  } catch (error) {
    console.warn('Session tracking failed:', error);
  }
}

function bindAuth() {
  if (window.__authBound) return;
  window.__authBound = true;

  $('#authForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#authSubmit');
    const email = $('#email').value.trim();
    const password = $('#password').value;

    if (state.isSignup && (!$('#fullName').value.trim() || !$('#businessName').value.trim())) {
      toast('Enter your name and business name.');
      return;
    }

    setButtonBusy(button, true, state.isSignup ? 'Creating account...' : 'Signing in...');

    const result = state.isSignup
      ? await sb.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: $('#fullName').value.trim(),
              business_name: $('#businessName').value.trim()
            }
          }
        })
      : await sb.auth.signInWithPassword({ email, password });

    setButtonBusy(button, false);

    if (result.error) {
      toast(result.error.message);
      return;
    }

    toast(state.isSignup
      ? 'Account created. Check your email if confirmation is required.'
      : 'Signed in successfully.');
  });

  $('#toggleAuth').addEventListener('click', () => {
    state.isSignup = !state.isSignup;
    $('#signupFields').hidden = !state.isSignup;
    $('#authTitle').textContent = state.isSignup ? 'Create your account' : 'Welcome back';
    $('#authSubtitle').textContent = state.isSignup
      ? 'Set up your business workspace and start invoicing.'
      : 'Sign in to manage your invoices, receipts, and clients.';
    $('#authSubmit').textContent = state.isSignup ? 'Create account' : 'Sign in';
    $('#toggleAuth').textContent = state.isSignup
      ? 'Already have an account? Sign in'
      : 'New here? Create an account';
  });

  $('#forgotPassword').addEventListener('click', async () => {
    const email = $('#email').value.trim();
    if (!email) {
      toast('Enter your email address first.');
      return;
    }
    const redirectTo = `${location.origin}${location.pathname}`;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    toast(error ? error.message : 'Password reset email sent.');
  });
}

function bindApp() {
  if (window.__appBound) return;
  window.__appBound = true;

  $('#signOut').addEventListener('click', () => sb.auth.signOut());
  $$('.nav-item').forEach(button => button.addEventListener('click', () => go(button.dataset.page)));
  $('#newInvoiceBtn').addEventListener('click', () => openDocument('invoice'));
  $('#newReceiptBtn').addEventListener('click', () => openDocument('receipt'));
  $('#addClientBtn').addEventListener('click', () => openClient());
  $('#addCatalogBtn').addEventListener('click', () => openCatalog());
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#documentSearch').addEventListener('input', renderDocuments);
  $('#documentFilter').addEventListener('change', renderDocuments);

  $$('[data-go]').forEach(button => button.addEventListener('click', () => go(button.dataset.go)));
  $$('[data-action]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.action;
    if (action === 'invoice') openDocument('invoice');
    if (action === 'receipt') openDocument('receipt');
    if (action === 'client') openClient();
  }));

  $('#chooseLogo').addEventListener('click', () => $('#logoInput').click());
  $('#logoDrop').addEventListener('click', () => $('#logoInput').click());
  $('#logoDrop').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') $('#logoInput').click();
  });
  $('#logoInput').addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (file) prepareLogo(file);
  });
  $('#logoDrop').addEventListener('dragover', event => {
    event.preventDefault();
    $('#logoDrop').classList.add('dragging');
  });
  $('#logoDrop').addEventListener('dragleave', () => $('#logoDrop').classList.remove('dragging'));
  $('#logoDrop').addEventListener('drop', event => {
    event.preventDefault();
    $('#logoDrop').classList.remove('dragging');
    const file = event.dataTransfer.files?.[0];
    if (file) prepareLogo(file);
  });
  $('#removeLogo').addEventListener('click', () => {
    state.logoDraft = '';
    renderLogoPreview('');
    toast('Logo removed from preview. Save settings to confirm.');
  });

  document.addEventListener('click', async (event) => {
    const viewButton = event.target.closest('[data-doc-view]');
    const pdfButton = event.target.closest('[data-doc-pdf]');
    const emailButton = event.target.closest('[data-doc-email]');
    const reminderButton = event.target.closest('[data-doc-reminder]');
    const paymentButton = event.target.closest('[data-doc-payment]');
    const duplicateButton = event.target.closest('[data-doc-duplicate]');
    const shareButton = event.target.closest('[data-doc-share]');
    const paidButton = event.target.closest('[data-doc-paid]');
    const editClientButton = event.target.closest('[data-edit-client]');
    const deleteClientButton = event.target.closest('[data-delete-client]');
    const editItemButton = event.target.closest('[data-edit-item]');
    const deleteItemButton = event.target.closest('[data-delete-item]');

    if (viewButton) await viewDocument(viewButton.dataset.docView);
    if (pdfButton) await downloadDocumentPDF(pdfButton.dataset.docPdf);
    if (emailButton) await openEmailComposer(emailButton.dataset.docEmail, 'document');
    if (reminderButton) await openEmailComposer(reminderButton.dataset.docReminder, 'reminder');
    if (paymentButton) openRecordPayment(paymentButton.dataset.docPayment);
    if (duplicateButton) await duplicateDocument(duplicateButton.dataset.docDuplicate);
    if (shareButton) await shareDocument(shareButton.dataset.docShare);
    if (paidButton) await markDocumentPaid(paidButton.dataset.docPaid);
    if (editClientButton) openClient(state.clients.find(client => client.id === editClientButton.dataset.editClient));
    if (deleteClientButton) await deleteClient(deleteClientButton.dataset.deleteClient);
    if (editItemButton) openCatalog(state.catalog.find(item => item.id === editItemButton.dataset.editItem));
    if (deleteItemButton) await deleteCatalogItem(deleteItemButton.dataset.deleteItem);
  });
}

function go(page) {
  state.page = page;
  $$('.page').forEach(section => section.classList.remove('active'));
  $(`#page-${page}`)?.classList.add('active');
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === page));

  const [eyebrow, title] = PAGE_TITLES[page] || ['', ''];
  $('#pageEyebrow').textContent = eyebrow;
  $('#pageTitle').textContent = title;

  if (page === 'admin') loadAdmin();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function effectiveStatus(document) {
  if (
    document.kind === 'invoice' &&
    !['paid', 'cancelled'].includes(document.status) &&
    Number(document.balance) > 0 &&
    document.due_date &&
    document.due_date < todayISO()
  ) return 'overdue';
  return document.status;
}

function renderAll() {
  const user = state.session.user;
  const businessName = state.business?.name || 'My Business';
  const displayName = state.profile?.full_name || businessName || 'User';
  const logo = state.business?.logo_data_url || '';

  $('#sidebarBusinessName').textContent = businessName;
  $('#welcomeBusinessName').textContent = businessName;
  $('#sidebarName').textContent = displayName;
  $('#sidebarEmail').textContent = user.email || '';
  $('#avatarText').textContent = (displayName || user.email || 'U')[0].toUpperCase();

  applyLogo(logo);
  document.documentElement.style.setProperty('--primary', state.business?.accent_color || '#2457d6');

  const isAdmin = state.profile?.role === 'admin' || user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();
  $$('.admin-only').forEach(element => element.hidden = !isAdmin);

  renderDashboard();
  renderDocuments();
  renderClients();
  renderCatalog();
  fillSettings();
}

function applyLogo(logo) {
  const show = Boolean(logo);
  $('#sidebarLogo').hidden = !show;
  $('#sidebarLogoFallback').hidden = show;
  $('#avatarLogo').hidden = !show;
  $('#avatarText').hidden = show;

  if (show) {
    $('#sidebarLogo').src = logo;
    $('#avatarLogo').src = logo;
  } else {
    $('#sidebarLogo').removeAttribute('src');
    $('#avatarLogo').removeAttribute('src');
  }
}

function renderDashboard() {
  const invoices = state.documents.filter(document => document.kind === 'invoice' && document.status !== 'cancelled');
  $('#statInvoiced').textContent = money(invoices.reduce((sum, document) => sum + Number(document.total || 0), 0));
  $('#statOutstanding').textContent = money(invoices.reduce((sum, document) => sum + Number(document.balance || 0), 0));
  $('#statPaid').textContent = money(invoices.reduce((sum, document) => sum + Number(document.amount_paid || 0), 0));
  $('#statClients').textContent = String(state.clients.length);
  $('#recentDocuments').innerHTML = documentTable(state.documents.slice(0, 6), true);
}

function documentTable(documents, compact = false) {
  if (!documents.length) return '<div class="empty">No documents yet. Create your first invoice.</div>';

  return `
    <table class="data-table">
      <thead>
        <tr>
          <th>Number</th>
          <th>Client</th>
          <th>Status</th>
          <th>Total</th>
          <th>Date</th>
          ${compact ? '' : '<th>Actions</th>'}
        </tr>
      </thead>
      <tbody>
        ${documents.map(document => {
          const status = effectiveStatus(document);
          const clientEmail = document.client_snapshot?.email || '';
          const hasBalance = document.kind === 'invoice' && Number(document.balance || 0) > 0;
          const canTakePayment = hasBalance && !['cancelled'].includes(status);
          const canRemind = hasBalance && Boolean(clientEmail);
          const sentMeta = document.last_sent_at
            ? `<small class="send-meta">Emailed ${esc(shortDateTime(document.last_sent_at))}${Number(document.send_count || 0) > 1 ? ` · ${Number(document.send_count)} times` : ''}</small>`
            : '<small class="send-meta">Not emailed yet</small>';

          return `
            <tr>
              <td><strong>${esc(document.number)}</strong><br><small>${esc(document.kind)}</small>${sentMeta}</td>
              <td>${esc(document.client_snapshot?.name || '—')}<br><small>${esc(clientEmail || 'No email')}</small></td>
              <td><span class="badge badge-${esc(status)}">${esc(status)}</span></td>
              <td>${money(document.total)}${document.kind === 'invoice' ? `<br><small>Balance ${money(document.balance)}</small>` : ''}</td>
              <td>${shortDate(document.issue_date)}</td>
              ${compact ? '' : `
                <td>
                  <div class="table-actions">
                    <button class="action-btn action-primary" data-doc-email="${attr(document.id)}">Email</button>
                    ${canRemind ? `<button class="action-btn" data-doc-reminder="${attr(document.id)}">Reminder</button>` : ''}
                    ${canTakePayment ? `<button class="action-btn paid" data-doc-payment="${attr(document.id)}">Payment</button>` : ''}
                    <button class="action-btn" data-doc-view="${attr(document.id)}">View</button>
                    <button class="action-btn" data-doc-pdf="${attr(document.id)}">PDF</button>
                    <button class="action-btn" data-doc-share="${attr(document.id)}">Share</button>
                    <button class="action-btn" data-doc-duplicate="${attr(document.id)}">Duplicate</button>
                  </div>
                </td>
              `}
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

function renderDocuments() {
  const search = ($('#documentSearch')?.value || '').toLowerCase().trim();
  const filter = $('#documentFilter')?.value || 'all';

  const documents = state.documents.filter(document => {
    const status = effectiveStatus(document);
    const matchesSearch = `${document.number} ${document.kind} ${document.client_snapshot?.name || ''}`
      .toLowerCase()
      .includes(search);
    const matchesFilter = filter === 'all' || status === filter;
    return matchesSearch && matchesFilter;
  });

  $('#documentsTable').innerHTML = documentTable(documents, false);
}

function renderClients() {
  $('#clientsGrid').innerHTML = state.clients.length
    ? state.clients.map(client => `
      <article class="mini-card">
        <h4>${esc(client.name)}</h4>
        <p>${esc(client.company || '')}</p>
        <p>${esc(client.email || 'No email')}</p>
        <p>${esc(client.phone || 'No phone')}</p>
        <p>${esc([client.city, client.state].filter(Boolean).join(', '))}</p>
        <div class="mini-actions">
          <button class="btn btn-ghost btn-small" data-edit-client="${attr(client.id)}">Edit</button>
          <button class="btn btn-danger btn-small" data-delete-client="${attr(client.id)}">Delete</button>
        </div>
      </article>
    `).join('')
    : '<div class="empty">No clients saved yet.</div>';
}

function renderCatalog() {
  $('#catalogGrid').innerHTML = state.catalog.length
    ? state.catalog.map(item => `
      <article class="mini-card">
        <h4>${esc(item.name)}</h4>
        <p>${esc(item.description || 'No description')}</p>
        <p>${item.taxable ? 'Taxable' : 'Non-taxable'}</p>
        <p class="mini-card-price">${money(item.unit_price)}</p>
        <div class="mini-actions">
          <button class="btn btn-ghost btn-small" data-edit-item="${attr(item.id)}">Edit</button>
          <button class="btn btn-danger btn-small" data-delete-item="${attr(item.id)}">Delete</button>
        </div>
      </article>
    `).join('')
    : '<div class="empty">No products or services yet.</div>';
}

function fillSettings() {
  const business = state.business;
  $('#setBusinessName').value = business.name || '';
  $('#setEmail').value = business.email || '';
  $('#setPhone').value = business.phone || '';
  $('#setWebsite').value = business.website || '';
  $('#setAddress').value = business.address1 || '';
  $('#setAddress2').value = business.address2 || '';
  $('#setCity').value = business.city || '';
  $('#setState').value = business.state || '';
  $('#setZip').value = business.postal_code || '';
  $('#setCountry').value = business.country || 'United States';
  $('#setTaxId').value = business.tax_id || '';
  $('#setCurrency').value = business.currency || 'USD';
  $('#setInvoicePrefix').value = business.invoice_prefix || 'INV';
  $('#setReceiptPrefix').value = business.receipt_prefix || 'RCT';
  $('#setColor').value = business.accent_color || '#2457d6';
  $('#setTaxRate').value = business.default_tax_rate || 0;
  $('#setTerms').value = business.default_terms || '';
  $('#setPaymentInstructions').value = business.payment_instructions || '';
  $('#setEmailReplyTo').value = business.email_reply_to || business.email || '';
  $('#setPaymentLink').value = business.payment_link || '';
  $('#setEmailSubject').value = business.email_subject_template || 'Invoice {number} from {business}';
  $('#setEmailMessage').value = business.email_message_template || 'Hello {client},\n\nPlease find {kind} {number} from {business} attached. The total is {total} and the balance due is {balance}.\n\nThank you.';
  state.logoDraft = undefined;
  renderLogoPreview(business.logo_data_url || '');
}

function renderLogoPreview(logo) {
  $('#logoPreview').innerHTML = logo
    ? `<img src="${attr(logo)}" alt="Business logo preview">`
    : '<span>No logo</span>';
}

async function prepareLogo(file) {
  if (!file.type.startsWith('image/')) {
    toast('Choose a PNG, JPG, or WebP image.');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast('Logo must be smaller than 5 MB.');
    return;
  }

  try {
    const dataUrl = await compressImage(file, 900, 420);
    state.logoDraft = dataUrl;
    renderLogoPreview(dataUrl);
    toast('Logo ready. Click Save business settings.');
  } catch (error) {
    console.error(error);
    toast('Unable to process this logo.');
  }
}

function compressImage(file, maxWidth, maxHeight) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const image = new Image();
      image.onerror = reject;
      image.onload = () => {
        const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);

        let output = canvas.toDataURL('image/jpeg', 0.88);
        if (output.length > 850000) output = canvas.toDataURL('image/jpeg', 0.72);
        resolve(output);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function saveSettings(event) {
  event.preventDefault();
  const button = $('#saveSettingsBtn');
  setButtonBusy(button, true);

  const patch = {
    name: $('#setBusinessName').value.trim(),
    email: $('#setEmail').value.trim(),
    phone: $('#setPhone').value.trim(),
    website: $('#setWebsite').value.trim(),
    address1: $('#setAddress').value.trim(),
    address2: $('#setAddress2').value.trim(),
    city: $('#setCity').value.trim(),
    state: $('#setState').value.trim(),
    postal_code: $('#setZip').value.trim(),
    country: $('#setCountry').value.trim() || 'United States',
    tax_id: $('#setTaxId').value.trim(),
    currency: $('#setCurrency').value,
    invoice_prefix: ($('#setInvoicePrefix').value.trim() || 'INV').toUpperCase(),
    receipt_prefix: ($('#setReceiptPrefix').value.trim() || 'RCT').toUpperCase(),
    accent_color: $('#setColor').value,
    default_tax_rate: Number($('#setTaxRate').value || 0),
    default_terms: $('#setTerms').value.trim(),
    payment_instructions: $('#setPaymentInstructions').value.trim(),
    email_reply_to: $('#setEmailReplyTo').value.trim(),
    payment_link: $('#setPaymentLink').value.trim(),
    email_subject_template: $('#setEmailSubject').value.trim() || 'Invoice {number} from {business}',
    email_message_template: $('#setEmailMessage').value.trim() || 'Hello {client},\n\nPlease find {kind} {number} from {business} attached.\n\nThank you.'
  };

  if (state.logoDraft !== undefined) patch.logo_data_url = state.logoDraft;

  const { data, error } = await sb
    .from('businesses')
    .update(patch)
    .eq('id', state.business.id)
    .select()
    .single();

  setButtonBusy(button, false);

  if (error) {
    toast(error.message);
    return;
  }

  state.business = data;
  state.logoDraft = undefined;
  renderAll();
  toast('Business settings saved.');
}

function modal(title, eyebrow, html) {
  $('#modalTitle').textContent = title;
  $('#modalEyebrow').textContent = eyebrow;
  $('#modalBody').innerHTML = html;
  $('#modal').showModal();
}

function openClient(client = {}) {
  modal(
    client.id ? 'Edit client' : 'Add client',
    'Client details',
    `
      <input type="hidden" id="clientId" value="${attr(client.id || '')}">
      <div class="form-grid">
        <label><span>Name</span><input id="clientName" value="${attr(client.name || '')}" required></label>
        <label><span>Company</span><input id="clientCompany" value="${attr(client.company || '')}"></label>
        <label><span>Email</span><input id="clientEmail" type="email" value="${attr(client.email || '')}"></label>
        <label><span>Phone</span><input id="clientPhone" value="${attr(client.phone || '')}"></label>
        <label class="span-2"><span>Street address</span><input id="clientAddress" value="${attr(client.address1 || '')}"></label>
        <label class="span-2"><span>Address line 2</span><input id="clientAddress2" value="${attr(client.address2 || '')}"></label>
        <label><span>City</span><input id="clientCity" value="${attr(client.city || '')}"></label>
        <label><span>State</span><input id="clientState" value="${attr(client.state || '')}"></label>
        <label><span>ZIP code</span><input id="clientZip" value="${attr(client.postal_code || '')}"></label>
        <label><span>Country</span><input id="clientCountry" value="${attr(client.country || 'United States')}"></label>
        <label class="span-2"><span>Notes</span><textarea id="clientNotes">${esc(client.notes || '')}</textarea></label>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" id="saveClient">Save client</button></div>
    `
  );

  $('#saveClient').addEventListener('click', async () => {
    const button = $('#saveClient');
    const name = $('#clientName').value.trim();
    if (!name) return toast('Client name is required.');

    const payload = {
      business_id: state.business.id,
      name,
      company: $('#clientCompany').value.trim(),
      email: $('#clientEmail').value.trim(),
      phone: $('#clientPhone').value.trim(),
      address1: $('#clientAddress').value.trim(),
      address2: $('#clientAddress2').value.trim(),
      city: $('#clientCity').value.trim(),
      state: $('#clientState').value.trim(),
      postal_code: $('#clientZip').value.trim(),
      country: $('#clientCountry').value.trim() || 'United States',
      notes: $('#clientNotes').value.trim()
    };

    setButtonBusy(button, true);
    const id = $('#clientId').value;
    const query = id
      ? sb.from('clients').update(payload).eq('id', id)
      : sb.from('clients').insert(payload);
    const { error } = await query;
    setButtonBusy(button, false);

    if (error) return toast(error.message);
    $('#modal').close();
    await refreshData();
    toast('Client saved.');
  });
}

async function deleteClient(id) {
  if (!confirm('Delete this client? Existing invoices will remain.')) return;
  const { error } = await sb.from('clients').delete().eq('id', id);
  if (error) return toast(error.message);
  await refreshData();
  toast('Client deleted.');
}

function openCatalog(item = {}) {
  modal(
    item.id ? 'Edit item' : 'Add product or service',
    'Catalog item',
    `
      <input type="hidden" id="itemId" value="${attr(item.id || '')}">
      <div class="form-grid">
        <label><span>Name</span><input id="itemName" value="${attr(item.name || '')}" required></label>
        <label><span>Price</span><input id="itemPrice" type="number" min="0" step="0.01" value="${attr(item.unit_price || 0)}"></label>
        <label class="span-2"><span>Description</span><textarea id="itemDescription">${esc(item.description || '')}</textarea></label>
        <label><span>Tax setting</span><select id="itemTaxable"><option value="true">Taxable</option><option value="false">Non-taxable</option></select></label>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" id="saveItem">Save item</button></div>
    `
  );
  $('#itemTaxable').value = String(item.taxable !== false);

  $('#saveItem').addEventListener('click', async () => {
    const button = $('#saveItem');
    const name = $('#itemName').value.trim();
    if (!name) return toast('Item name is required.');

    const payload = {
      business_id: state.business.id,
      name,
      unit_price: Number($('#itemPrice').value || 0),
      description: $('#itemDescription').value.trim(),
      taxable: $('#itemTaxable').value === 'true',
      active: true
    };

    setButtonBusy(button, true);
    const id = $('#itemId').value;
    const query = id
      ? sb.from('catalog_items').update(payload).eq('id', id)
      : sb.from('catalog_items').insert(payload);
    const { error } = await query;
    setButtonBusy(button, false);

    if (error) return toast(error.message);
    $('#modal').close();
    await refreshData();
    toast('Catalog item saved.');
  });
}

async function deleteCatalogItem(id) {
  if (!confirm('Delete this product or service?')) return;
  const { error } = await sb.from('catalog_items').delete().eq('id', id);
  if (error) return toast(error.message);
  await refreshData();
  toast('Catalog item deleted.');
}

function catalogOptions() {
  return state.catalog
    .filter(item => item.active !== false)
    .map(item => `<option value="${attr(item.id)}">${esc(item.name)} — ${money(item.unit_price)}</option>`)
    .join('');
}

function openDocument(kind) {
  const isInvoice = kind === 'invoice';

  modal(
    `New ${kind}`,
    isInvoice ? 'Bill a client' : 'Record a payment',
    `
      <div class="document-form-section">
        <h4>Customer and dates</h4>
        <div class="form-grid">
          <label><span>Client</span><select id="docClient"><option value="">Select client</option>${state.clients.map(client => `<option value="${attr(client.id)}">${esc(client.name)}</option>`).join('')}</select></label>
          <label><span>Issue date</span><input id="docIssueDate" type="date" value="${todayISO()}"></label>
          <label><span>${isInvoice ? 'Due date' : 'Payment date'}</span><input id="docDate" type="date" value="${isInvoice ? addDaysISO(14) : todayISO()}"></label>
          ${isInvoice ? '' : `
            <label><span>Payment method</span><select id="docPaymentMethod"><option value="Cash">Cash</option><option value="Card">Card</option><option value="Zelle">Zelle</option><option value="Check">Check</option><option value="Bank transfer">Bank transfer</option><option value="Other">Other</option></select></label>
            <label class="span-2"><span>Payment reference</span><input id="docPaymentReference" placeholder="Transaction, check, or confirmation number"></label>
          `}
        </div>
      </div>

      <div class="document-form-section">
        <h4>Products and services</h4>
        <div class="line-items" id="lineItems"></div>
        <button type="button" class="link-btn" id="addLine">+ Add another line</button>
      </div>

      <div class="totals-layout">
        <div class="document-form-section">
          <h4>Adjustments and notes</h4>
          <div class="form-grid">
            <label><span>Discount type</span><select id="docDiscountType"><option value="fixed">Fixed amount</option><option value="percent">Percentage</option></select></label>
            <label><span>Discount value</span><input id="docDiscount" type="number" value="0" min="0" step="0.01"></label>
            <label><span>Tax rate %</span><input id="docTax" type="number" value="${attr(state.business.default_tax_rate || 0)}" min="0" step="0.01"></label>
            <label><span>Shipping / other</span><input id="docShipping" type="number" value="0" min="0" step="0.01"></label>
            <label class="span-2"><span>Notes</span><textarea id="docNotes" placeholder="Thank you for your business."></textarea></label>
            <label class="span-2"><span>Terms</span><textarea id="docTerms">${esc(state.business.default_terms || '')}</textarea></label>
          </div>
        </div>

        <div class="totals-box">
          <div class="total-line"><span>Subtotal</span><strong id="subtotal">${money(0)}</strong></div>
          <div class="total-line"><span>Discount</span><strong id="discountTotal">-${money(0)}</strong></div>
          <div class="total-line"><span>Tax</span><strong id="taxTotal">${money(0)}</strong></div>
          <div class="total-line"><span>Shipping / other</span><strong id="shippingTotal">${money(0)}</strong></div>
          <div class="total-line grand"><span>Total</span><strong id="grandTotal">${money(0)}</strong></div>
        </div>
      </div>

      <div class="modal-actions"><button type="button" class="btn btn-primary" id="saveDocument">Save ${kind}</button></div>
    `
  );

  const addLine = () => {
    $('#lineItems').insertAdjacentHTML('beforeend', `
      <div class="line-row">
        <label><span>Catalog item</span><select class="li-catalog"><option value="">Custom item</option>${catalogOptions()}</select></label>
        <label><span>Description</span><input class="li-desc" placeholder="Service or product"></label>
        <label><span>Qty</span><input class="li-qty" type="number" value="1" min="0.01" step="0.01"></label>
        <label><span>Rate</span><input class="li-rate" type="number" value="0" min="0" step="0.01"></label>
        <label><span>Amount</span><input class="li-total" readonly value="0.00"></label>
        <button type="button" class="icon-btn li-remove" aria-label="Remove line">×</button>
      </div>
    `);
    bindLineRows();
  };

  $('#addLine').addEventListener('click', addLine);
  addLine();
  $('#saveDocument').addEventListener('click', () => saveDocument(kind));
  ['docTax', 'docDiscount', 'docDiscountType', 'docShipping'].forEach(id => $(`#${id}`).addEventListener('input', calculateDocument));
}

function bindLineRows() {
  $$('.line-row').forEach(row => {
    if (row.dataset.bound) return;
    row.dataset.bound = 'true';

    $('.li-catalog', row).addEventListener('change', event => {
      const item = state.catalog.find(catalogItem => catalogItem.id === event.target.value);
      if (item) {
        $('.li-desc', row).value = item.description || item.name;
        $('.li-rate', row).value = Number(item.unit_price || 0).toFixed(2);
      }
      calculateDocument();
    });

    $$('.li-desc,.li-qty,.li-rate', row).forEach(input => input.addEventListener('input', calculateDocument));
    $('.li-remove', row).addEventListener('click', () => {
      row.remove();
      calculateDocument();
    });
  });
  calculateDocument();
}

function documentTotals() {
  const items = $$('.line-row').map((row, index) => {
    const quantity = Number($('.li-qty', row).value || 0);
    const unitPrice = Number($('.li-rate', row).value || 0);
    const lineTotal = quantity * unitPrice;
    $('.li-total', row).value = lineTotal.toFixed(2);

    return {
      description: $('.li-desc', row).value.trim(),
      quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
      sort_order: index,
      business_id: state.business.id,
      taxable: true
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const discountType = $('#docDiscountType').value;
  const discountValue = Math.max(0, Number($('#docDiscount').value || 0));
  const discountAmount = discountType === 'percent'
    ? Math.min(subtotal, subtotal * discountValue / 100)
    : Math.min(subtotal, discountValue);
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxRate = Math.max(0, Number($('#docTax').value || 0));
  const taxAmount = taxableBase * taxRate / 100;
  const shippingAmount = Math.max(0, Number($('#docShipping').value || 0));
  const total = taxableBase + taxAmount + shippingAmount;

  return { items, subtotal, discountType, discountValue, discountAmount, taxRate, taxAmount, shippingAmount, total };
}

function calculateDocument() {
  const totals = documentTotals();
  $('#subtotal').textContent = money(totals.subtotal);
  $('#discountTotal').textContent = `-${money(totals.discountAmount)}`;
  $('#taxTotal').textContent = money(totals.taxAmount);
  $('#shippingTotal').textContent = money(totals.shippingAmount);
  $('#grandTotal').textContent = money(totals.total);
}

async function saveDocument(kind) {
  const button = $('#saveDocument');
  const client = state.clients.find(item => item.id === $('#docClient').value);
  if (!client) return toast('Choose a client.');

  const totals = documentTotals();
  const items = totals.items.filter(item => item.description && item.quantity > 0);
  if (!items.length) return toast('Add at least one valid line item.');

  setButtonBusy(button, true, `Saving ${kind}...`);

  const { data: number, error: numberError } = await sb.rpc('next_document_number', { p_kind: kind });
  if (numberError) {
    setButtonBusy(button, false);
    return toast(numberError.message);
  }

  const isReceipt = kind === 'receipt';
  const payload = {
    business_id: state.business.id,
    client_id: client.id,
    kind,
    number,
    status: isReceipt ? 'paid' : 'draft',
    issue_date: $('#docIssueDate').value,
    due_date: $('#docDate').value,
    client_snapshot: client,
    subtotal: totals.subtotal,
    discount_type: totals.discountType,
    discount_value: totals.discountValue,
    discount_amount: totals.discountAmount,
    tax_rate: totals.taxRate,
    tax_amount: totals.taxAmount,
    shipping_amount: totals.shippingAmount,
    total: totals.total,
    amount_paid: isReceipt ? totals.total : 0,
    balance: isReceipt ? 0 : totals.total,
    payment_method: isReceipt ? $('#docPaymentMethod').value : '',
    payment_reference: isReceipt ? $('#docPaymentReference').value.trim() : '',
    notes: $('#docNotes').value.trim(),
    terms: $('#docTerms').value.trim(),
    currency: state.business.currency || 'USD'
  };

  const { data: document, error: documentError } = await sb
    .from('documents')
    .insert(payload)
    .select()
    .single();

  if (documentError) {
    setButtonBusy(button, false);
    return toast(documentError.message);
  }

  const itemRows = items.map(item => ({ ...item, document_id: document.id }));
  const { error: itemsError } = await sb.from('document_items').insert(itemRows);

  if (itemsError) {
    await sb.from('documents').delete().eq('id', document.id);
    setButtonBusy(button, false);
    return toast(itemsError.message);
  }

  try {
    await sb.rpc('track_usage', {
      p_event_type: `${kind}_created`,
      p_metadata: { document_id: document.id }
    });
  } catch (error) {
    console.warn('Usage tracking failed:', error);
  }

  setButtonBusy(button, false);
  $('#modal').close();
  await refreshData();
  toast(`${kind[0].toUpperCase()}${kind.slice(1)} created.`);
}

async function getDocumentWithItems(id) {
  const document = state.documents.find(item => item.id === id);
  if (!document) throw new Error('Document not found.');

  const { data: items, error } = await sb
    .from('document_items')
    .select('*')
    .eq('document_id', id)
    .order('sort_order');

  if (error) throw error;
  return { document, items: items || [] };
}

async function viewDocument(id) {
  try {
    const { document, items } = await getDocumentWithItems(id);
    const business = state.business;
    const client = document.client_snapshot || {};
    const logo = business.logo_data_url || '';
    const status = effectiveStatus(document);

    modal(
      `${document.kind === 'invoice' ? 'Invoice' : 'Receipt'} ${document.number}`,
      `${status} document`,
      `
        <div class="doc-sheet">
          <div class="doc-head">
            <div class="doc-brand">
              <div class="doc-logo">${logo ? `<img src="${attr(logo)}" alt="Business logo">` : 'LOGO'}</div>
              <div class="doc-business">
                <h3>${esc(business.name)}</h3>
                <p>${esc(business.address1 || '')}</p>
                <p>${esc([business.city, business.state, business.postal_code].filter(Boolean).join(', '))}</p>
                <p>${esc(business.phone || '')}${business.email ? ` · ${esc(business.email)}` : ''}</p>
              </div>
            </div>
            <div class="doc-title">
              <h2>${document.kind.toUpperCase()}</h2>
              <strong>${esc(document.number)}</strong>
              <p><span class="badge badge-${esc(status)}">${esc(status)}</span></p>
            </div>
          </div>

          <div class="doc-parties">
            <div class="doc-block doc-client"><small>Bill to</small><strong>${esc(client.name || '')}</strong><p>${esc(client.company || '')}</p><p>${esc(client.address1 || '')}</p><p>${esc([client.city, client.state, client.postal_code].filter(Boolean).join(', '))}</p><p>${esc(client.email || '')}</p></div>
            <div class="doc-block doc-meta"><small>Document details</small><p><strong>Issue date:</strong> ${shortDate(document.issue_date)}</p><p><strong>${document.kind === 'invoice' ? 'Due date' : 'Payment date'}:</strong> ${shortDate(document.due_date)}</p>${document.payment_method ? `<p><strong>Payment:</strong> ${esc(document.payment_method)}</p>` : ''}${document.payment_reference ? `<p><strong>Reference:</strong> ${esc(document.payment_reference)}</p>` : ''}</div>
          </div>

          <table class="doc-items">
            <thead><tr><th>Description</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>${items.map(item => `<tr><td>${esc(item.description)}</td><td>${Number(item.quantity)}</td><td>${money(item.unit_price)}</td><td>${money(item.line_total)}</td></tr>`).join('')}</tbody>
          </table>

          <div class="doc-summary">
            <div><span>Subtotal</span><strong>${money(document.subtotal)}</strong></div>
            ${Number(document.discount_amount) ? `<div><span>Discount</span><strong>-${money(document.discount_amount)}</strong></div>` : ''}
            ${Number(document.tax_amount) ? `<div><span>Tax</span><strong>${money(document.tax_amount)}</strong></div>` : ''}
            ${Number(document.shipping_amount) ? `<div><span>Shipping / other</span><strong>${money(document.shipping_amount)}</strong></div>` : ''}
            <div class="doc-grand"><span>Total</span><strong>${money(document.total)}</strong></div>
            ${document.kind === 'invoice' ? `<div><span>Paid</span><strong>${money(document.amount_paid)}</strong></div><div><span>Balance</span><strong>${money(document.balance)}</strong></div>` : ''}
          </div>

          ${(document.notes || document.terms || business.payment_instructions) ? `
            <div class="doc-notes">
              ${document.notes ? `<h4>Notes</h4><p>${esc(document.notes)}</p>` : ''}
              ${document.terms ? `<h4>Terms</h4><p>${esc(document.terms)}</p>` : ''}
              ${business.payment_instructions ? `<h4>Payment instructions</h4><p>${esc(business.payment_instructions)}</p>` : ''}
            </div>
          ` : ''}
        </div>
        <div class="modal-actions"><button type="button" class="btn btn-secondary" id="closePreview">Close</button><button type="button" class="btn btn-primary" id="previewPDF">Download PDF</button></div>
      `
    );

    $('#closePreview').addEventListener('click', () => $('#modal').close());
    $('#previewPDF').addEventListener('click', () => downloadDocumentPDF(id));
  } catch (error) {
    toast(error.message);
  }
}

function hexToRgb(hex) {
  const clean = (hex || '#2457d6').replace('#', '');
  const normalized = clean.length === 3 ? clean.split('').map(char => char + char).join('') : clean;
  return [
    parseInt(normalized.slice(0, 2), 16) || 36,
    parseInt(normalized.slice(2, 4), 16) || 87,
    parseInt(normalized.slice(4, 6), 16) || 214
  ];
}

async function buildDocumentPDF(id, saveFile = false) {
  try {
    toast('Preparing PDF...');
    const { document, items } = await getDocumentWithItems(id);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const business = state.business;
    const client = document.client_snapshot || {};
    const [red, green, blue] = hexToRgb(business.accent_color);
    const left = 16;
    const right = 194;
    let y = 16;

    if (business.logo_data_url) {
      try {
        pdf.addImage(business.logo_data_url, 'JPEG', left, y, 38, 20, undefined, 'FAST');
      } catch (error) {
        console.warn('Logo could not be added to PDF', error);
      }
    } else {
      pdf.setFillColor(red, green, blue);
      pdf.roundedRect(left, y, 20, 20, 3, 3, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'bold');
      pdf.text('IP', left + 10, y + 12, { align: 'center' });
    }

    pdf.setTextColor(23, 32, 51);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text(business.name || 'My Business', left, y + 28);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    const businessLines = [
      business.address1,
      business.address2,
      [business.city, business.state, business.postal_code].filter(Boolean).join(', '),
      business.phone,
      business.email,
      business.website
    ].filter(Boolean);
    businessLines.forEach((line, index) => pdf.text(String(line), left, y + 34 + index * 4));

    pdf.setTextColor(red, green, blue);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(24);
    pdf.text(document.kind.toUpperCase(), right, y + 6, { align: 'right' });
    pdf.setTextColor(23, 32, 51);
    pdf.setFontSize(10);
    pdf.text(document.number, right, y + 13, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(`Issue: ${shortDate(document.issue_date)}`, right, y + 20, { align: 'right' });
    pdf.text(`${document.kind === 'invoice' ? 'Due' : 'Paid'}: ${shortDate(document.due_date)}`, right, y + 25, { align: 'right' });

    y = 58;
    pdf.setDrawColor(225, 229, 235);
    pdf.line(left, y, right, y);
    y += 9;

    pdf.setTextColor(102, 112, 133);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('BILL TO', left, y);
    y += 6;
    pdf.setTextColor(23, 32, 51);
    pdf.setFontSize(10);
    pdf.text(client.name || '', left, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    const clientLines = [
      client.company,
      client.address1,
      client.address2,
      [client.city, client.state, client.postal_code].filter(Boolean).join(', '),
      client.email,
      client.phone
    ].filter(Boolean);
    clientLines.forEach((line, index) => pdf.text(String(line), left, y + 5 + index * 4));

    y = Math.max(94, y + 8 + clientLines.length * 4);

    const drawHeader = () => {
      pdf.setFillColor(red, green, blue);
      pdf.rect(left, y, right - left, 9, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.text('DESCRIPTION', left + 3, y + 6);
      pdf.text('QTY', 131, y + 6, { align: 'right' });
      pdf.text('RATE', 160, y + 6, { align: 'right' });
      pdf.text('AMOUNT', right - 3, y + 6, { align: 'right' });
      y += 9;
    };

    drawHeader();

    for (const item of items) {
      if (y > 250) {
        pdf.addPage();
        y = 18;
        drawHeader();
      }
      pdf.setTextColor(23, 32, 51);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      const descriptionLines = pdf.splitTextToSize(String(item.description || ''), 93);
      const rowHeight = Math.max(9, descriptionLines.length * 4 + 3);
      pdf.text(descriptionLines, left + 3, y + 5);
      pdf.text(String(Number(item.quantity)), 131, y + 5, { align: 'right' });
      pdf.text(money(item.unit_price), 160, y + 5, { align: 'right' });
      pdf.text(money(item.line_total), right - 3, y + 5, { align: 'right' });
      pdf.setDrawColor(232, 235, 240);
      pdf.line(left, y + rowHeight, right, y + rowHeight);
      y += rowHeight;
    }

    y += 7;
    const summaryX = 132;
    const summary = [
      ['Subtotal', money(document.subtotal)],
      ...(Number(document.discount_amount) ? [['Discount', `-${money(document.discount_amount)}`]] : []),
      ...(Number(document.tax_amount) ? [['Tax', money(document.tax_amount)]] : []),
      ...(Number(document.shipping_amount) ? [['Shipping / other', money(document.shipping_amount)]] : [])
    ];

    pdf.setFontSize(8.5);
    summary.forEach(([label, value]) => {
      pdf.setTextColor(102, 112, 133);
      pdf.text(label, summaryX, y);
      pdf.setTextColor(23, 32, 51);
      pdf.text(value, right, y, { align: 'right' });
      y += 6;
    });

    pdf.setDrawColor(red, green, blue);
    pdf.setLineWidth(.7);
    pdf.line(summaryX, y, right, y);
    y += 7;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(23, 32, 51);
    pdf.text('TOTAL', summaryX, y);
    pdf.setTextColor(red, green, blue);
    pdf.text(money(document.total), right, y, { align: 'right' });
    y += 10;

    if (document.kind === 'invoice') {
      pdf.setFontSize(8.5);
      pdf.setTextColor(102, 112, 133);
      pdf.text(`Paid: ${money(document.amount_paid)}   Balance: ${money(document.balance)}`, right, y, { align: 'right' });
      y += 8;
    }

    const notes = [
      document.notes ? `Notes: ${document.notes}` : '',
      document.terms ? `Terms: ${document.terms}` : '',
      business.payment_instructions ? `Payment instructions: ${business.payment_instructions}` : ''
    ].filter(Boolean).join('\n\n');

    if (notes) {
      if (y > 245) {
        pdf.addPage();
        y = 18;
      }
      pdf.setDrawColor(225, 229, 235);
      pdf.line(left, y, right, y);
      y += 7;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(102, 112, 133);
      pdf.text(pdf.splitTextToSize(notes, 178), left, y);
    }

    const filename = `${document.number}-${(client.name || 'client').replace(/[^a-z0-9]+/gi, '-')}.pdf`;
    if (saveFile) {
      pdf.save(filename);
      toast('PDF downloaded.');
    }
    return { pdf, filename, document, items };
  } catch (error) {
    console.error(error);
    throw error;
  }
}

async function downloadDocumentPDF(id) {
  try {
    await buildDocumentPDF(id, true);
  } catch (error) {
    toast(error.message || 'Unable to create PDF.');
  }
}

function templateValues(document) {
  const client = document.client_snapshot || {};
  return {
    client: client.name || 'Customer',
    business: state.business?.name || 'My Business',
    number: document.number || '',
    kind: document.kind || 'document',
    total: money(document.total),
    balance: money(document.balance),
    due_date: shortDate(document.due_date),
    issue_date: shortDate(document.issue_date)
  };
}

function applyTemplate(template, document) {
  return Object.entries(templateValues(document)).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    String(template || '')
  );
}

async function readFunctionError(error) {
  try {
    if (error?.context?.json) return await error.context.json();
  } catch {}
  return null;
}

async function openEmailComposer(id, mode = 'document') {
  const document = state.documents.find(item => item.id === id);
  if (!document) return toast('Document not found.');

  const client = document.client_snapshot || {};
  const isReminder = mode === 'reminder';
  const subject = isReminder
    ? `Payment reminder: Invoice ${document.number} from ${state.business.name}`
    : applyTemplate(
        state.business.email_subject_template || 'Invoice {number} from {business}',
        document
      );
  const message = isReminder
    ? `Hello ${client.name || 'Customer'},\n\nThis is a friendly reminder that invoice ${document.number} has a balance of ${money(document.balance)} due ${shortDate(document.due_date)}. Please contact us if payment has already been sent or you need assistance.\n\nThank you,\n${state.business.name}`
    : applyTemplate(
        state.business.email_message_template ||
          'Hello {client},\n\nPlease find {kind} {number} from {business} attached. The total is {total} and the balance due is {balance}.\n\nThank you.',
        document
      );

  modal(
    isReminder ? 'Send payment reminder' : `Email ${document.kind}`,
    document.number,
    `
      <div class="email-summary">
        <div><span>Client</span><strong>${esc(client.name || '—')}</strong></div>
        <div><span>Document</span><strong>${esc(document.number)}</strong></div>
        <div><span>${document.kind === 'invoice' ? 'Balance' : 'Total'}</span><strong>${document.kind === 'invoice' ? money(document.balance) : money(document.total)}</strong></div>
      </div>
      <div class="form-grid">
        <label class="span-2"><span>Send to</span><input id="emailRecipient" type="email" value="${attr(client.email || '')}" placeholder="client@example.com"></label>
        <label class="span-2"><span>Subject</span><input id="emailSubject" value="${attr(subject)}"></label>
        <label class="span-2"><span>Message</span><textarea id="emailMessage" rows="9">${esc(message)}</textarea></label>
        <label class="span-2 checkbox-label"><input id="emailAttachPdf" type="checkbox" checked><span>Attach a professional PDF copy</span></label>
      </div>
      <div class="service-note">Sent securely from Invoice Pro. Client replies go to your business reply-to email.</div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="openEmailApp">Open email app</button>
        <button type="button" class="btn btn-primary" id="sendEmailNow">${isReminder ? 'Send reminder' : 'Send email'}</button>
      </div>
    `
  );

  $('#openEmailApp').addEventListener('click', async () => {
    const recipient = $('#emailRecipient').value.trim();
    const emailSubject = $('#emailSubject').value.trim();
    const emailMessage = $('#emailMessage').value.trim();
    if (!recipient) return toast('Enter the client email address.');
    if ($('#emailAttachPdf').checked) await downloadDocumentPDF(id);
    location.href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailMessage + '\n\nPlease attach the downloaded PDF.')}`;
  });

  $('#sendEmailNow').addEventListener('click', async () => {
    const button = $('#sendEmailNow');
    const recipient = $('#emailRecipient').value.trim();
    const emailSubject = $('#emailSubject').value.trim();
    const emailMessage = $('#emailMessage').value.trim();
    if (!recipient || !emailSubject || !emailMessage) {
      return toast('Recipient, subject, and message are required.');
    }

    setButtonBusy(button, true, 'Sending...');
    try {
      let pdfBase64 = '';
      let filename = `${document.number}.pdf`;
      if ($('#emailAttachPdf').checked) {
        const built = await buildDocumentPDF(id, false);
        filename = built.filename;
        pdfBase64 = built.pdf.output('datauristring').split(',')[1] || '';
      }

      const { data, error } = await sb.functions.invoke('send-invoice-email', {
        body: {
          documentId: id,
          recipient,
          subject: emailSubject,
          message: emailMessage,
          emailType: isReminder ? 'reminder' : (document.kind === 'receipt' ? 'receipt' : 'document'),
          pdfBase64,
          filename
        }
      });

      if (error) {
        const details = await readFunctionError(error);
        if (details?.code === 'EMAIL_NOT_CONFIGURED') {
          toast('Email provider setup is required. Use Open email app for now.');
        } else {
          toast(details?.error || error.message || 'Unable to send email.');
        }
        return;
      }

      if (!data?.success) return toast(data?.error || 'Unable to send email.');
      $('#modal').close();
      await refreshData();
      toast(`Email sent to ${recipient}.`);
    } catch (error) {
      console.error(error);
      toast(error.message || 'Unable to send email.');
    } finally {
      setButtonBusy(button, false);
    }
  });
}

async function duplicateDocument(id) {
  const document = state.documents.find(item => item.id === id);
  if (!document) return toast('Document not found.');
  if (!confirm(`Create a new draft copy of ${document.number}?`)) return;

  const { error } = await sb.rpc('duplicate_document', { p_document_id: id });
  if (error) return toast(error.message);

  await refreshData();
  toast('Draft copy created.');
}

function openRecordPayment(id) {
  const document = state.documents.find(item => item.id === id);
  if (!document) return toast('Invoice not found.');
  const balance = Number(document.balance || 0);
  if (balance <= 0) return toast('This invoice has no remaining balance.');

  modal(
    'Record payment',
    document.number,
    `
      <div class="payment-callout"><span>Current balance</span><strong>${money(balance)}</strong></div>
      <div class="form-grid">
        <label><span>Payment amount</span><input id="paymentAmount" type="number" min="0.01" max="${balance}" step="0.01" value="${balance.toFixed(2)}"></label>
        <label><span>Payment date</span><input id="paymentDate" type="datetime-local" value="${new Date().toISOString().slice(0,16)}"></label>
        <label><span>Payment method</span><select id="paymentMethod"><option>Cash</option><option>Card</option><option>Zelle</option><option>Check</option><option>Bank transfer</option><option>Other</option></select></label>
        <label><span>Reference</span><input id="paymentReference" placeholder="Transaction or check number"></label>
        <label class="span-2"><span>Notes</span><textarea id="paymentNotes" placeholder="Optional payment note"></textarea></label>
        <label class="span-2 checkbox-label"><input id="createReceipt" type="checkbox" checked><span>Create a receipt for this payment</span></label>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-primary" id="savePayment">Record payment</button></div>
    `
  );

  $('#savePayment').addEventListener('click', async () => {
    const button = $('#savePayment');
    const amount = Number($('#paymentAmount').value || 0);
    if (!(amount > 0) || amount > balance) {
      return toast('Enter a payment no greater than the balance.');
    }

    setButtonBusy(button, true, 'Recording...');
    try {
      const paidAt = new Date($('#paymentDate').value || Date.now()).toISOString();
      const method = $('#paymentMethod').value;
      const reference = $('#paymentReference').value.trim();
      const notes = $('#paymentNotes').value.trim();
      const newAmountPaid = Number(document.amount_paid || 0) + amount;
      const newBalance = Math.max(0, Number(document.total || 0) - newAmountPaid);
      const newStatus = newBalance <= 0 ? 'paid' : 'partial';

      const { error: paymentError } = await sb.from('payments').insert({
        document_id: document.id,
        business_id: state.business.id,
        amount,
        method,
        reference,
        paid_at: paidAt,
        notes
      });
      if (paymentError) return toast(paymentError.message);

      const { error: updateError } = await sb.from('documents').update({
        amount_paid: newAmountPaid,
        balance: newBalance,
        status: newStatus,
        paid_at: newBalance <= 0 ? paidAt : document.paid_at
      }).eq('id', document.id);
      if (updateError) return toast(updateError.message);

      if ($('#createReceipt').checked) {
        const { data: receiptNumber, error: numberError } = await sb.rpc('next_document_number', { p_kind: 'receipt' });
        if (!numberError) {
          const { data: receipt, error: receiptError } = await sb.from('documents').insert({
            business_id: state.business.id,
            client_id: document.client_id,
            kind: 'receipt',
            number: receiptNumber,
            status: 'paid',
            issue_date: paidAt.slice(0, 10),
            due_date: paidAt.slice(0, 10),
            client_snapshot: document.client_snapshot,
            subtotal: amount,
            discount_type: 'fixed',
            discount_value: 0,
            discount_amount: 0,
            tax_rate: 0,
            tax_amount: 0,
            shipping_amount: 0,
            total: amount,
            amount_paid: amount,
            balance: 0,
            payment_method: method,
            payment_reference: reference,
            notes: `Payment received for invoice ${document.number}${notes ? ` — ${notes}` : ''}`,
            terms: '',
            currency: document.currency || state.business.currency || 'USD',
            paid_at: paidAt
          }).select().single();

          if (!receiptError && receipt) {
            await sb.from('document_items').insert({
              document_id: receipt.id,
              business_id: state.business.id,
              description: `Payment toward invoice ${document.number}`,
              quantity: 1,
              unit_price: amount,
              taxable: false,
              line_total: amount,
              sort_order: 0
            });
          }
        }
      }

      $('#modal').close();
      await refreshData();
      toast(newBalance <= 0 ? 'Payment recorded. Invoice is paid.' : 'Partial payment recorded.');
    } finally {
      setButtonBusy(button, false);
    }
  });
}

async function shareDocument(id) {
  try {
    const built = await buildDocumentPDF(id, false);
    const blob = built.pdf.output('blob');
    const file = new File([blob], built.filename, { type: 'application/pdf' });
    const shareData = {
      title: `${built.document.kind} ${built.document.number}`,
      text: `${state.business.name} sent ${built.document.kind} ${built.document.number}.`,
      files: [file]
    };

    if (navigator.canShare?.(shareData)) {
      await navigator.share(shareData);
    } else {
      built.pdf.save(built.filename);
      toast('PDF downloaded. You can now share it.');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') toast(error.message || 'Unable to share document.');
  }
}

async function markDocumentPaid(id) {
  openRecordPayment(id);
}

async function refreshData() {
  await loadBase();
  renderAll();
}

async function loadAdmin() {
  const [
    { data: stats, error: statsError },
    { data: users, error: usersError }
  ] = await Promise.all([
    sb.rpc('admin_platform_stats'),
    sb.rpc('admin_user_usage')
  ]);

  if (statsError || usersError) {
    toast((statsError || usersError).message);
    return;
  }

  $('#adminUsers').textContent = stats?.totalUsers ?? stats?.totalusers ?? 0;
  $('#adminActive').textContent = stats?.activeUsers30d ?? stats?.activeusers30d ?? 0;
  $('#adminInvoices').textContent = stats?.totalInvoices ?? stats?.totalinvoices ?? 0;
  $('#adminDocuments').textContent = stats?.totalDocuments ?? stats?.totaldocuments ?? 0;

  $('#adminUsersTable').innerHTML = users?.length
    ? `
      <table class="data-table">
        <thead><tr><th>Business</th><th>Email</th><th>Joined</th><th>Last active</th><th>Clients</th><th>Invoices</th><th>Receipts</th><th>Billed</th></tr></thead>
        <tbody>${users.map(user => `
          <tr>
            <td><strong>${esc(user.business_name || '')}</strong><br><small>${esc(user.full_name || '')}</small></td>
            <td>${esc(user.email || '')}</td>
            <td>${new Date(user.joined_at).toLocaleDateString()}</td>
            <td>${new Date(user.last_seen_at).toLocaleDateString()}</td>
            <td>${Number(user.client_count || 0)}</td>
            <td>${Number(user.invoice_count || 0)}</td>
            <td>${Number(user.receipt_count || 0)}</td>
            <td>${money(user.total_billed || 0)}</td>
          </tr>
        `).join('')}</tbody>
      </table>
    `
    : '<div class="empty">No customer accounts yet.</div>';
}

boot();
