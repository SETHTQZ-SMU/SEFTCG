// Reads and writes the site's data files in its GitHub repo, so the inventory can be updated from
// the browser. Every publish is a single commit, and GitHub Pages redeploys the site from it.

const API = 'https://api.github.com'

export function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function textToBase64(text) {
  return bytesToBase64(new TextEncoder().encode(text))
}

function base64ToText(b64) {
  const binary = atob(b64.replace(/\n/g, ''))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export class GitHubRepo {
  constructor({ owner, name, branch = 'main', token }) {
    this.owner = owner
    this.name = name
    this.branch = branch
    this.token = token
  }

  async request(path, options = {}) {
    const res = await fetch(`${API}/repos/${this.owner}/${this.name}${path}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    if (!res.ok) {
      let detail = ''
      try {
        detail = (await res.json()).message
      } catch {
        /* no body */
      }
      const err = new Error(explain(res.status, detail))
      err.status = res.status
      throw err
    }
    return res.status === 204 ? null : res.json()
  }

  /** Checks the token can reach the repo and write to it. */
  async verify() {
    const repo = await this.request('')
    if (!repo.permissions?.push) {
      throw new Error('This token can read the repo but not change it. Give it "Contents: Read and write" access.')
    }
    return repo
  }

  async readJson(path) {
    const file = await this.request(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`)
    return JSON.parse(base64ToText(file.content))
  }

  /**
   * Commits many changes at once.
   * files: [{ path, base64 }] to add or replace, deletions: [path] to remove.
   */
  async commit(message, files, deletions = []) {
    const ref = await this.request(`/git/ref/heads/${encodeURIComponent(this.branch)}`)
    const parentSha = ref.object.sha
    const parent = await this.request(`/git/commits/${parentSha}`)

    const tree = []
    for (const f of files) {
      const blob = await this.request('/git/blobs', {
        method: 'POST',
        body: JSON.stringify({ content: f.base64, encoding: 'base64' }),
      })
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
    }
    for (const path of deletions) tree.push({ path, mode: '100644', type: 'blob', sha: null })

    const newTree = await this.request('/git/trees', {
      method: 'POST',
      body: JSON.stringify({ base_tree: parent.tree.sha, tree }),
    })
    const commit = await this.request('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [parentSha] }),
    })
    await this.request(`/git/refs/heads/${encodeURIComponent(this.branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha }),
    })
    return commit
  }
}

function explain(status, detail) {
  if (status === 401) return 'GitHub did not accept that token. It may have expired or been mistyped.'
  if (status === 403) return `GitHub refused the request${detail ? `: ${detail}` : ''}. Check the token has Contents read and write access to this repo.`
  if (status === 404) return 'Repo, branch or file not found. Check the repo name, and that the token has access to it.'
  if (status === 409 || status === 422) return `GitHub could not apply the change${detail ? `: ${detail}` : ''}. Reload and try again.`
  return `GitHub error ${status}${detail ? `: ${detail}` : ''}`
}
