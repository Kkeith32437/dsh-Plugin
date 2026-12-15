// Check before storing data. Previews, clipboard copies and exports share the same journal.
const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu
const credential = /(?:api[-_ ]?key|access[-_ ]?key|token|password|passwd|secret|cookie|authorization|密码|密钥|令牌)["']?\s*[:=：]\s*\S|(?:\bbearer|--(?:token|api-key|password|secret))\s+\S/iu
const keyMaterial = /\b(?:gh[pousr]_|github_pat_|sk-)[a-z0-9_-]{12,}|-----BEGIN [\w ]*PRIVATE KEY-----/iu
const homeOrDrive = /\b[a-z]:[\\/]|\\\\|file:\/+|(?:~[\w.-]*|\$HOME|%USERPROFILE%)[\\/]/iu
const rootedPath = /(?:^|[\s"'=(（：,，\[<\x60]|:(?!\/\/))\/{1,2}(?!fixnote(?:\s|$))[^\s/]|(?<![\w./-])\/(?:Users|home|private|tmp|var|opt|mnt|Volumes)\//iu

function containsIdentifier(text: string): boolean {
  return email.test(text) || credential.test(text) || keyMaterial.test(text)
}

export function privateNote(text: string): boolean {
  return homeOrDrive.test(text) || rootedPath.test(text) || containsIdentifier(text)
}

const privateEntry = /^(?:\.env(?:\..*)?|\.git|\.dsh|\.ssh|\.aws|\.gnupg|\.venv|\.npmrc|\.netrc|\.pypirc|node_modules|id_(?:rsa|ed25519|ecdsa)|credentials(?:\..*)?|.*\.(?:pem|key|p12|pfx))$/iu

/** Only project-relative, slash-normalized paths may enter a record. */
export function reportablePath(path: string): boolean {
  if (path === '.') return true
  if (path.length > 300 || /[\\:\p{Cc}\p{Cf}\p{Zl}\p{Zp}\x60]/u.test(path) || containsIdentifier(path)) return false
  return path.split('/').every(part =>
    !!part && part !== '.' && part !== '..' && !part.startsWith('~') && !privateEntry.test(part))
}
