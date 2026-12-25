(function () {
  const CONN_STORAGE_KEY = 'fc_github_conn_v1';

  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeSet(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = (b64 || '').replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  const defaultConn = {
    owner: '',
    repo: '',
    branch: 'main',
    dir: 'data',
    tokenMode: 'single',
    tokenSingle: '',
    tokenPart1: '',
    tokenPart2: '',
    dataFile: 'flashcards-data.json',
    configFile: 'flashcards-config.json',
    autoBackup: false
  };

  function loadConn() {
    return Object.assign({}, defaultConn, safeGet(CONN_STORAGE_KEY, {}));
  }

  function saveConn(conn) {
    const merged = Object.assign({}, defaultConn, conn);
    safeSet(CONN_STORAGE_KEY, merged);
    return merged;
  }

  function resolveToken(conn) {
    if (conn.tokenMode === 'split') {
      return ((conn.tokenPart1 || '').trim() + (conn.tokenPart2 || '').trim());
    }
    return (conn.tokenSingle || '').trim();
  }

  function buildPath(conn, filename) {
    const dir = (conn.dir || '').replace(/^\/+|\/+$/g, '');
    const file = (filename || '').replace(/^\/+/, '');
    return dir ? `${dir}/${file}` : file;
  }

  function validateConn(conn) {
    const token = resolveToken(conn);
    if (!conn.owner || !conn.repo) {
      throw new Error('请先填写 GitHub 用户名 (Owner) 和仓库名 (Repo)。');
    }
    if (!token) {
      throw new Error('请填写有效的 GitHub Token。');
    }
    return token;
  }

  async function apiRequest(conn, endpoint, options = {}) {
    const token = validateConn(conn);
    const url = `https://api.github.com${endpoint}`;
    const res = await fetch(url, {
      ...options,
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    if (!res.ok) {
      const msg = (json && json.message) ? json.message : `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async function testConnection(conn) {
    const info = await apiRequest(conn, `/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}`);
    return {
      fullName: info.full_name,
      private: info.private,
      defaultBranch: info.default_branch
    };
  }

  async function getFileJson(conn, filename) {
    const path = buildPath(conn, filename);
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    const branch = encodeURIComponent(conn.branch || 'main');
    try {
      const data = await apiRequest(
        conn,
        `/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}/contents/${encodedPath}?ref=${branch}`
      );
      const decoded = base64ToUtf8(data.content || '');
      return {
        exists: true,
        sha: data.sha,
        content: JSON.parse(decoded)
      };
    } catch (err) {
      if (err.status === 404) {
        return { exists: false, sha: null, content: null };
      }
      throw err;
    }
  }

  async function putFileJson(conn, filename, payloadObj, commitMsg) {
    const path = buildPath(conn, filename);
    const encodedPath = path.split('/').map(encodeURIComponent).join('/');
    let sha = null;
    try {
      const existing = await getFileJson(conn, filename);
      if (existing.exists) sha = existing.sha;
    } catch (_) {}

    const body = {
      message: commitMsg || `sync ${filename} at ${new Date().toISOString()}`,
      content: utf8ToBase64(JSON.stringify(payloadObj, null, 2)),
      branch: conn.branch || 'main'
    };
    if (sha) body.sha = sha;

    return apiRequest(
      conn,
      `/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}/contents/${encodedPath}`,
      { method: 'PUT', body: JSON.stringify(body) }
    );
  }

  function exportSplitConfig(conn) {
    const token = resolveToken(conn);
    const mid = Math.ceil(token.length / 2);
    return {
      schema: 'daily-flashcards-github-conn-v1',
      part1_repo_and_head: {
        owner: conn.owner,
        repo: conn.repo,
        branch: conn.branch || 'main',
        dir: conn.dir || '',
        dataFile: conn.dataFile || 'flashcards-data.json',
        configFile: conn.configFile || 'flashcards-config.json',
        autoBackup: !!conn.autoBackup,
        tokenPart1: token.slice(0, mid)
      },
      part2_tail: {
        tokenPart2: token.slice(mid)
      }
    };
  }

  function parseImportedConn(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('无效的连接配置 JSON');
    if (obj.part1_repo_and_head && obj.part2_tail) {
      const p1 = obj.part1_repo_and_head;
      const p2 = obj.part2_tail;
      return saveConn({
        owner: p1.owner || '',
        repo: p1.repo || '',
        branch: p1.branch || 'main',
        dir: p1.dir || '',
        dataFile: p1.dataFile || 'flashcards-data.json',
        configFile: p1.configFile || 'flashcards-config.json',
        autoBackup: !!p1.autoBackup,
        tokenMode: 'split',
        tokenPart1: p1.tokenPart1 || '',
        tokenPart2: p2.tokenPart2 || '',
        tokenSingle: ''
      });
    }
    return saveConn(obj);
  }

  window.GitHubSync = {
    loadConn,
    saveConn,
    resolveToken,
    testConnection,
    getFileJson,
    putFileJson,
    exportSplitConfig,
    parseImportedConn
  };
})();
