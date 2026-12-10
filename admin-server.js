const http = require('node:http');
const path = require('node:path');
const { constants, createReadStream, createWriteStream, promises: fs } = require('node:fs');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const rootDirectory = __dirname;
const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const maximumFileSize = 1024 * 1024 * 1024;
const adminUsername = 'Admin48Dz';
const adminPasswordSalt = Buffer.from('8b1719aa69b89ff14f3bf274817800e4', 'hex');
const adminPasswordHash = Buffer.from('d106bd7b9b65b6e4d0cdb1fb72318f19da402c29631dc4149517f63cb9b10d539c884230cfa2a39dd65f4a664799523c52f780ec9f62c4fa218d7c1f72bf01e0', 'hex');
const sessionCookieName = 'relizane_admin_session';
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const maximumLoginAttempts = 5;
const loginLockMs = 15 * 60 * 1000;
const uploadFolders = new Set(['matieres', 'annales', 'videos']);
const programmes = new Set(['licence-1', 'licence-2', 'licence-3', 'master-1-ia', 'master-2-ia']);
const semesters = new Set(['semestre-1', 'semestre-2']);
const resourceTypes = new Set(['cours', 'td', 'tp', 'examen', 'video']);
const allowedExtensions = new Set(['.pdf', '.doc', '.docx', '.mp4']);
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
};

let uploadQueue = Promise.resolve();
const sessions = new Map();
const loginAttempts = new Map();

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function parseCookies(request) {
  return Object.fromEntries((request.headers.cookie || '').split(';').map((part) => {
    const separator = part.indexOf('=');
    return separator < 0 ? ['', ''] : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(([name]) => name));
}

function getSession(request) {
  const token = parseCookies(request)[sessionCookieName];
  if (!token) {
    return null;
  }
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return token;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  return !origin || origin === `http://${host}:${port}`;
}

function constantTimeStringMatch(actualValue, expectedValue) {
  const actual = Buffer.from(String(actualValue));
  const expected = Buffer.from(expectedValue);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function validCredentials(username, password) {
  if (!constantTimeStringMatch(username, adminUsername)) {
    scryptSync(String(password || ''), adminPasswordSalt, adminPasswordHash.length);
    return false;
  }
  const candidateHash = scryptSync(String(password || ''), adminPasswordSalt, adminPasswordHash.length);
  return timingSafeEqual(candidateHash, adminPasswordHash);
}

async function readJsonBody(request, maximumBytes = 4096) {
  const chunks = [];
  let bytesRead = 0;
  for await (const chunk of request) {
    bytesRead += chunk.length;
    if (bytesRead > maximumBytes) {
      throw Object.assign(new Error('Requête trop volumineuse.'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Requête de connexion invalide.'), { statusCode: 400 });
  }
}

function loginLockFor(clientAddress) {
  const attempt = loginAttempts.get(clientAddress);
  if (!attempt || attempt.lockedUntil <= Date.now()) {
    if (attempt) {
      loginAttempts.delete(clientAddress);
    }
    return null;
  }
  return attempt;
}

function registerFailedLogin(clientAddress) {
  const attempt = loginAttempts.get(clientAddress) || { failures: 0, lockedUntil: 0 };
  attempt.failures += 1;
  if (attempt.failures >= maximumLoginAttempts) {
    attempt.lockedUntil = Date.now() + loginLockMs;
  }
  loginAttempts.set(clientAddress, attempt);
}

async function handleLogin(request, response) {
  if (!sameOrigin(request)) {
    sendJson(response, 403, { error: 'Origine de connexion refusée.' });
    request.resume();
    return;
  }

  const clientAddress = request.socket.remoteAddress || 'local';
  if (loginLockFor(clientAddress)) {
    sendJson(response, 429, { error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
    request.resume();
    return;
  }

  try {
    const credentials = await readJsonBody(request);
    if (!validCredentials(credentials.username, credentials.password)) {
      registerFailedLogin(clientAddress);
      sendJson(response, 401, { error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }

    loginAttempts.delete(clientAddress);
    const token = randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + sessionLifetimeMs);
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': `${sessionCookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionLifetimeMs / 1000}`
    });
    response.end(JSON.stringify({ authenticated: true }));
  } catch (error) {
    sendJson(response, error.statusCode || 400, { error: error.message });
  }
}

function protectAdminRoute(request, response, pathname) {
  if (!['/admin.html', '/assets/js/admin.js', '/api/catalogue'].includes(pathname)
    && !(pathname === '/api/resources' && ['POST', 'DELETE'].includes(request.method))) {
    return true;
  }
  if (getSession(request)) {
    return true;
  }
  if (request.method === 'GET' && ['/admin.html', '/assets/js/admin.js'].includes(pathname)) {
    response.writeHead(302, { Location: '/admin-login.html', 'Cache-Control': 'no-store' }).end();
  } else {
    sendJson(response, 401, { error: 'Connexion administrateur requise.' });
  }
  request.resume();
  return false;
}

function normalizeFilename(value) {
  const basename = path.posix.basename(String(value || '').replaceAll('\\', '/'));
  return basename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim();
}

async function readCatalogue() {
  const cataloguePath = path.join(rootDirectory, 'assets', 'js', 'catalogue.js');
  const source = await fs.readFile(cataloguePath, 'utf8');
  const match = source.match(/^\s*window\.CATALOGUE\s*=\s*([\s\S]*?)\s*;\s*$/);
  if (!match) {
    throw new Error('Le fichier catalogue.js ne contient pas le format attendu.');
  }

  const catalogue = JSON.parse(match[1]);
  if (!Array.isArray(catalogue)) {
    throw new Error('Le catalogue doit être une liste de ressources.');
  }
  return catalogue;
}

async function writeCatalogue(catalogue) {
  const cataloguePath = path.join(rootDirectory, 'assets', 'js', 'catalogue.js');
  const temporaryPath = `${cataloguePath}.${randomUUID()}.tmp`;
  const source = `window.CATALOGUE = ${JSON.stringify(catalogue, null, 2)};\n`;
  await fs.writeFile(temporaryPath, source, 'utf8');
  await fs.rename(temporaryPath, cataloguePath);
}

async function receiveUpload(request, targetPath) {
  const temporaryPath = `${targetPath}.${randomUUID()}.upload`;
  let bytesReceived = 0;
  const sizeGuard = new Transform({
    transform(chunk, encoding, callback) {
      bytesReceived += chunk.length;
      if (bytesReceived > maximumFileSize) {
        callback(Object.assign(new Error('Le fichier dépasse la limite de 1 Go.'), { statusCode: 413 }));
        return;
      }
      callback(null, chunk);
    }
  });

  try {
    await pipeline(request, sizeGuard, createWriteStream(temporaryPath, { flags: 'wx' }));
    if (bytesReceived === 0) {
      throw Object.assign(new Error('Le fichier est vide.'), { statusCode: 400 });
    }
    await fs.copyFile(temporaryPath, targetPath, constants.COPYFILE_EXCL);
  } finally {
    await fs.rm(temporaryPath, { force: true });
  }
}

async function saveResource(request, response, requestUrl) {
  const title = (requestUrl.searchParams.get('title') || '').trim();
  const category = requestUrl.searchParams.get('category') || '';
  const type = requestUrl.searchParams.get('type') || '';
  const programme = requestUrl.searchParams.get('programme') || '';
  const semester = requestUrl.searchParams.get('semester') || '';
  const description = (requestUrl.searchParams.get('description') || '').trim();
  const file = normalizeFilename(requestUrl.searchParams.get('filename'));
  const extension = path.extname(file).toLowerCase();

  if (!title || title.length > 100 || description.length > 240) {
    sendJson(response, 400, { error: 'Le titre ou la description ne respecte pas la longueur autorisée.' });
    request.resume();
    return;
  }
  if (!uploadFolders.has(category) || !resourceTypes.has(type) || !programmes.has(programme) || !semesters.has(semester) || !allowedExtensions.has(extension) || !file) {
    sendJson(response, 400, { error: 'Rubrique, parcours ou format de fichier invalide.' });
    request.resume();
    return;
  }
  const contentLength = Number(request.headers['content-length'] || 0);
  if (contentLength > maximumFileSize) {
    sendJson(response, 413, { error: 'Le fichier dépasse la limite de 1 Go.' });
    request.resume();
    return;
  }

  const folderPath = path.join(rootDirectory, 'fichiers', category);
  const targetPath = path.join(folderPath, file);
  const href = `fichiers/${category}/${encodeURIComponent(file)}`;

  try {
    const catalogue = await readCatalogue();
    if (catalogue.some((resource) => resource.href === href)) {
      sendJson(response, 409, { error: 'Un fichier portant ce nom existe déjà dans cette rubrique.' });
      request.resume();
      return;
    }

    await fs.mkdir(folderPath, { recursive: true });
    await receiveUpload(request, targetPath);
    const resource = { title, category, type, programme, semester, description, file, href };
    try {
      await writeCatalogue([...catalogue, resource]);
    } catch (error) {
      await fs.rm(targetPath, { force: true });
      throw error;
    }
    sendJson(response, 201, { resource });
  } catch (error) {
    const status = error.code === 'EEXIST' ? 409 : error.statusCode || 500;
    sendJson(response, status, { error: status === 409 ? 'Un fichier portant ce nom existe déjà.' : error.message });
  }
}

async function deleteResource(response, requestUrl) {
  const href = requestUrl.searchParams.get('href') || '';
  const catalogue = await readCatalogue();
  const resourceIndex = catalogue.findIndex((resource) => resource.href === href);
  if (resourceIndex < 0) {
    sendJson(response, 404, { error: 'Cette ressource n’existe plus dans le catalogue.' });
    return;
  }

  const resource = catalogue[resourceIndex];
  let decodedHref;
  try {
    decodedHref = decodeURIComponent(resource.href);
  } catch {
    sendJson(response, 400, { error: 'Le chemin du fichier est invalide.' });
    return;
  }

  const expectedFolder = path.resolve(rootDirectory, 'fichiers', resource.category);
  const targetPath = path.resolve(rootDirectory, decodedHref);
  if (!uploadFolders.has(resource.category)
    || !decodedHref.startsWith(`fichiers/${resource.category}/`)
    || path.dirname(targetPath) !== expectedFolder
    || path.basename(targetPath) !== resource.file) {
    sendJson(response, 400, { error: 'La ressource ne pointe pas vers un fichier géré par le site.' });
    return;
  }

  const archivedPath = `${targetPath}.${randomUUID()}.deleting`;
  let fileArchived = false;
  try {
    try {
      await fs.rename(targetPath, archivedPath);
      fileArchived = true;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }

    const updatedCatalogue = catalogue.filter((_, index) => index !== resourceIndex);
    try {
      await writeCatalogue(updatedCatalogue);
    } catch (error) {
      if (fileArchived) {
        await fs.rename(archivedPath, targetPath);
      }
      throw error;
    }

    if (fileArchived) {
      await fs.rm(archivedPath, { force: true });
    }
    sendJson(response, 200, { deleted: resource });
  } catch (error) {
    sendJson(response, 500, { error: error.message });
  }
}

async function serveStatic(request, response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end('Chemin invalide');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const normalizedRelativePath = relativePath.replaceAll('\\', '/');
  if (normalizedRelativePath === 'admin-server.js' || normalizedRelativePath.startsWith('.git/')) {
    response.writeHead(404).end('Fichier introuvable');
    return;
  }
  const filePath = path.resolve(rootDirectory, relativePath);
  if (filePath !== rootDirectory && !filePath.startsWith(`${rootDirectory}${path.sep}`)) {
    response.writeHead(403).end('Accès refusé');
    return;
  }

  try {
    const stats = await fs.stat(filePath);
    const resolvedPath = stats.isDirectory() ? path.join(filePath, 'index.html') : filePath;
    const contentType = contentTypes[path.extname(resolvedPath).toLowerCase()] || 'application/octet-stream';
    const headers = { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' };
    if (['admin.html', 'assets/js/admin.js', 'admin-login.html', 'assets/js/login.js'].includes(relativePath)) {
      headers['Cache-Control'] = 'no-store';
    }
    response.writeHead(200, headers);
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(resolvedPath).pipe(response);
  } catch {
    response.writeHead(404).end('Fichier introuvable');
  }
}

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://${host}:${port}`);

  if (requestUrl.pathname === '/api/login' && request.method === 'POST') {
    handleLogin(request, response);
    return;
  }

  if (requestUrl.pathname === '/api/session' && request.method === 'GET') {
    sendJson(response, 200, { authenticated: Boolean(getSession(request)) });
    return;
  }

  if (requestUrl.pathname === '/api/logout' && request.method === 'POST') {
    if (!sameOrigin(request)) {
      sendJson(response, 403, { error: 'Origine de déconnexion refusée.' });
      return;
    }
    const token = getSession(request);
    if (token) {
      sessions.delete(token);
    }
    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': `${sessionCookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`
    });
    response.end(JSON.stringify({ authenticated: false }));
    return;
  }

  if (!protectAdminRoute(request, response, requestUrl.pathname)) {
    return;
  }

  if (requestUrl.pathname === '/api/catalogue' && request.method === 'GET') {
    readCatalogue().then((catalogue) => sendJson(response, 200, catalogue)).catch((error) => {
      sendJson(response, 500, { error: error.message });
    });
    return;
  }

  if (requestUrl.pathname === '/api/resources' && request.method === 'POST') {
    const origin = request.headers.origin;
    if (origin && origin !== `http://${host}:${port}`) {
      sendJson(response, 403, { error: 'Les ajouts sont autorisés uniquement depuis cet outil local.' });
      request.resume();
      return;
    }

    const operation = uploadQueue.then(() => saveResource(request, response, requestUrl));
    uploadQueue = operation.catch(() => {});
    operation.catch((error) => sendJson(response, 500, { error: error.message }));
    return;
  }

  if (requestUrl.pathname === '/api/resources' && request.method === 'DELETE') {
    const origin = request.headers.origin;
    if (origin && origin !== `http://${host}:${port}`) {
      sendJson(response, 403, { error: 'Les suppressions sont autorisées uniquement depuis cet outil local.' });
      return;
    }

    const operation = uploadQueue.then(() => deleteResource(response, requestUrl));
    uploadQueue = operation.catch(() => {});
    operation.catch((error) => sendJson(response, 500, { error: error.message }));
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Méthode non autorisée');
    return;
  }
  serveStatic(request, response, requestUrl.pathname);
});

server.listen(port, host, () => {
  console.log(`Administration locale : http://${host}:${port}/admin.html`);
  console.log('Serveur lié uniquement à cet ordinateur. Arrêt : Ctrl+C.');
});