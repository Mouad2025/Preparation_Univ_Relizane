const form = document.querySelector('#resource-form');
const queueList = document.querySelector('#queue-list');
const queueCount = document.querySelector('#queue-count');
const submitButton = document.querySelector('#submit-resource');
const statusMessage = document.querySelector('#form-status');
const connectionState = document.querySelector('#connection-state');
const searchInput = document.querySelector('#admin-search');
const categoryFilter = document.querySelector('#admin-category-filter');
const typeFilter = document.querySelector('#admin-type-filter');
const programmeFilter = document.querySelector('#admin-program-filter');
const semesterFilter = document.querySelector('#admin-semester-filter');
const refreshButton = document.querySelector('#refresh-catalogue');
const filteredCount = document.querySelector('#filtered-count');
const logoutButton = document.querySelector('#admin-logout');
const resources = [];
let serverConnected = false;

const categoryLabels = {
  matieres: 'Matières',
  annales: 'Annales',
  videos: 'Vidéos'
};

const typeLabels = {
  cours: 'Cours',
  td: 'TD',
  tp: 'TP',
  examen: 'Examen',
  video: 'Vidéo'
};

const programmeLabels = {
  'licence-1': 'L1 · Tronc commun Mathématiques + Informatique',
  'licence-2': 'L2 · Systèmes informatiques',
  'licence-3': 'L3 · Systèmes informatiques',
  'master-1-ia': 'M1 · Intelligence artificielle',
  'master-2-ia': 'M2 · Intelligence artificielle',
};

const semesterLabels = {
  'semestre-1': 'Semestre 1',
  'semestre-2': 'Semestre 2'
};

function getExtension(filename = '') {
  return filename.split('.').pop().toLowerCase();
}

function getResourceType(resource) {
  return window.t(typeLabels[resource.type]
    || (resource.category === 'annales' ? 'Examen' : resource.category === 'videos' ? 'Vidéo' : 'Cours'));
}

function getResourceTypeKey(resource) {
  return Object.hasOwn(typeLabels, resource.type)
    ? resource.type
    : resource.category === 'annales' ? 'examen' : resource.category === 'videos' ? 'video' : 'cours';
}

function renderDashboard() {
  document.querySelector('#stat-total').textContent = String(resources.length);
  Object.keys(categoryLabels).forEach((category) => {
    const categoryCount = resources.filter((resource) => resource.category === category).length;
    document.querySelector(`#stat-${category}`).textContent = String(categoryCount);
  });
  document.querySelector('#semester-1-count').textContent = String(resources.filter((resource) => resource.semester === 'semestre-1').length);
  document.querySelector('#semester-2-count').textContent = String(resources.filter((resource) => resource.semester === 'semestre-2').length);
  document.querySelector('#semester-unspecified-count').textContent = String(resources.filter((resource) => !semesterLabels[resource.semester]).length);

  const programmeStats = document.querySelector('#programme-stats');
  programmeStats.replaceChildren();
  Object.entries(programmeLabels).forEach(([programme, label]) => {
    const count = resources.filter((resource) => resource.programme === programme).length;
    const row = document.createElement('div');
    row.className = 'programme-stat';
    const name = document.createElement('span');
    name.textContent = window.t(label);
    const track = document.createElement('span');
    track.className = 'programme-track';
    const bar = document.createElement('span');
    bar.style.width = `${resources.length ? Math.max(0, (count / resources.length) * 100) : 0}%`;
    track.append(bar);
    const value = document.createElement('strong');
    value.textContent = String(count);
    row.append(name, track, value);
    programmeStats.append(row);
  });
}

function renderQueue() {
  queueList.replaceChildren();
  queueCount.textContent = String(resources.length);
  const query = searchInput.value.trim().toLocaleLowerCase('fr');
  const selectedCategory = categoryFilter.value;
  const selectedType = typeFilter.value;
  const selectedProgramme = programmeFilter.value;
  const selectedSemester = semesterFilter.value;
  const visibleResources = resources.filter((resource) => {
    const matchesCategory = !selectedCategory || resource.category === selectedCategory;
    const matchesType = !selectedType || getResourceTypeKey(resource) === selectedType;
    const matchesProgramme = !selectedProgramme || resource.programme === selectedProgramme;
    const matchesSemester = selectedSemester === 'non-precise'
      ? !semesterLabels[resource.semester]
      : !selectedSemester || resource.semester === selectedSemester;
    const searchable = `${resource.title} ${resource.description || ''} ${resource.file} ${getResourceType(resource)} ${window.t(semesterLabels[resource.semester] || '')}`.toLocaleLowerCase(document.documentElement.lang);
    return matchesCategory && matchesType && matchesProgramme && matchesSemester && searchable.includes(query);
  });
  filteredCount.textContent = document.documentElement.lang === 'en'
    ? `${visibleResources.length} resource${visibleResources.length === 1 ? '' : 's'}`
    : document.documentElement.lang === 'ar'
      ? `${visibleResources.length} ${window.t('ressources')}`
      : `${visibleResources.length} ${window.t(visibleResources.length === 1 ? 'ressource' : 'ressources')}`;

  if (!visibleResources.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-queue';
    empty.textContent = window.t(resources.length ? 'Aucune ressource ne correspond à ces filtres.' : 'Aucune ressource enregistrée pour le moment.');
    queueList.append(empty);
    return;
  }

  visibleResources.forEach((resource) => {
    const row = document.createElement('article');
    row.className = 'queue-item dashboard-resource';
    const details = document.createElement('div');
    details.className = 'dashboard-resource-details';
    const heading = document.createElement('div');
    heading.className = 'dashboard-resource-heading';
    const title = document.createElement('strong');
    title.textContent = resource.title;
    const type = document.createElement('span');
    type.className = 'file-type';
    type.textContent = getResourceType(resource);
    heading.append(title, type);
    const metadata = document.createElement('span');
    metadata.className = 'dashboard-resource-meta';
    metadata.textContent = `${window.t(categoryLabels[resource.category] || 'Ressource')} · ${window.t(programmeLabels[resource.programme] || 'Parcours non précisé')} · ${window.t(semesterLabels[resource.semester] || 'Semestre non précisé')}`;
    const filename = document.createElement('code');
    filename.textContent = resource.file;
    details.append(heading, metadata, filename);
    if (resource.description) {
      const description = document.createElement('p');
      description.className = 'dashboard-resource-description';
      description.textContent = resource.description;
      details.append(description);
    }
    const openLink = document.createElement('a');
    openLink.className = 'admin-resource-open';
    openLink.href = resource.href;
    openLink.target = '_blank';
    openLink.rel = 'noopener';
    openLink.textContent = `${window.t('Ouvrir')} ↗`;
    const actions = document.createElement('div');
    actions.className = 'dashboard-resource-actions';
    actions.append(openLink);
    const deleteButton = document.createElement('button');
    deleteButton.className = 'admin-resource-delete';
    deleteButton.type = 'button';
    deleteButton.textContent = window.t('Supprimer');
    deleteButton.setAttribute('aria-label', `${window.t('Supprimer')} ${resource.title}`);
    deleteButton.addEventListener('click', async () => {
      const confirmed = window.confirm(`${window.t('Supprimer')} « ${resource.title} » et son fichier du site ? ${window.t('Cette action est définitive.')}`);
      if (!confirmed) {
        return;
      }

      deleteButton.disabled = true;
      try {
        const params = new URLSearchParams({ href: resource.href });
        const response = await fetch(`/api/resources?${params}`, { method: 'DELETE' });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'Impossible de supprimer cette ressource.');
        }
        const resourceIndex = resources.findIndex((entry) => entry.href === resource.href);
        if (resourceIndex !== -1) {
          resources.splice(resourceIndex, 1);
        }
        renderAll();
        statusMessage.textContent = `${window.t('Ressource supprimée :')} « ${resource.title} »`;
      } catch (error) {
        statusMessage.textContent = error.message;
        deleteButton.disabled = false;
      }
    });
    actions.append(deleteButton);
    row.append(details, actions);
    queueList.append(row);
  });
}

function renderAll() {
  renderDashboard();
  renderQueue();
}

async function loadCatalogue() {
  const response = await fetch('/api/catalogue', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Impossible de charger le catalogue local.');
  }
  const catalogue = await response.json();
  if (!Array.isArray(catalogue)) {
    throw new Error('Le catalogue reçu est invalide.');
  }
  resources.splice(0, resources.length, ...catalogue);
  renderAll();
}

async function connectToLocalServer() {
  if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    connectionState.textContent = window.t('Lancez le serveur local pour activer les ajouts.');
    connectionState.classList.add('is-offline');
    return;
  }

  try {
    await loadCatalogue();
    serverConnected = true;
    submitButton.disabled = false;
    connectionState.textContent = window.t('Serveur local connecté');
    connectionState.classList.add('is-online');
  } catch (error) {
    connectionState.textContent = window.t('Lancez « node admin-server.js » dans le dossier du site.');
    connectionState.classList.add('is-offline');
    statusMessage.textContent = error.message;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = form.elements.file.files[0];
  const title = form.elements.title.value.trim();
  const category = form.elements.category.value;
  const type = form.elements.type.value;
  const programme = form.elements.programme.value;
  const semester = form.elements.semester.value;
  const description = form.elements.description.value.trim();

  if (!serverConnected) {
    statusMessage.textContent = window.t('Connectez-vous au serveur local avant d’ajouter une ressource.');
    return;
  }
  if (!file) {
    statusMessage.textContent = window.t('Choisissez un fichier avant de continuer.');
    return;
  }

  const extension = getExtension(file.name);
  if (!['pdf', 'doc', 'docx', 'mp4'].includes(extension)) {
    statusMessage.textContent = window.t('Format non accepté. Choisissez un fichier PDF, DOC, DOCX ou MP4.');
    return;
  }

  const duplicate = resources.some((resource) => resource.category === category && resource.file.toLocaleLowerCase('fr') === file.name.toLocaleLowerCase('fr'));
  if (duplicate) {
    statusMessage.textContent = window.t('Ce nom de fichier existe déjà dans cette rubrique. Renommez le fichier ou retirez l’entrée existante.');
    return;
  }

  const params = new URLSearchParams({ title, category, type, programme, semester, description, filename: file.name });
  submitButton.disabled = true;
  statusMessage.textContent = window.t('Enregistrement du fichier…');
  try {
    const response = await fetch(`/api/resources?${params}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'Impossible d’enregistrer la ressource.');
    }
    resources.push(result.resource);
    form.reset();
    renderAll();
    statusMessage.textContent = `${window.t('Ressource enregistrée dans')} ${result.resource.href}.`;
  } catch (error) {
    statusMessage.textContent = error.message;
  } finally {
    submitButton.disabled = !serverConnected;
  }
});

searchInput.addEventListener('input', renderQueue);
categoryFilter.addEventListener('change', renderQueue);
typeFilter.addEventListener('change', renderQueue);
programmeFilter.addEventListener('change', renderQueue);
semesterFilter.addEventListener('change', renderQueue);
window.addEventListener('site-language-change', renderAll);
refreshButton.addEventListener('click', async () => {
  refreshButton.disabled = true;
  try {
    await loadCatalogue();
    statusMessage.textContent = window.t('Catalogue actualisé.');
  } catch (error) {
    statusMessage.textContent = error.message;
  } finally {
    refreshButton.disabled = false;
  }
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await fetch('/api/logout', { method: 'POST' });
  } catch {
    statusMessage.textContent = 'La session locale est terminée.';
  } finally {
    window.location.replace('/admin-login.html');
  }
});

connectToLocalServer();
renderAll();