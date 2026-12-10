/**
 * Which sprite files actually exist in the PokeAPI/sprites GitHub repo.
 *
 * PokéAPI sometimes lists a sprite URL whose file isn't there (or leaves a
 * null where a file exists). Instead of HEAD-requesting thousands of URLs,
 * we list the relevant repo folders once with the GitHub git-trees API
 * (a handful of cached requests) and check every URL against that list.
 */
import { cachedJson, fetchJson } from './cache.ts';

const REPO_API = 'https://api.github.com/repos/PokeAPI/sprites';
export const RAW_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/';

/** Folders (relative to the repo root) whose files we index. */
const FOLDERS = [
  'sprites/pokemon/other/showdown',
  'sprites/pokemon/versions/generation-v/black-white/animated',
  'sprites/pokemon/other/home',
  'sprites/pokemon/other/official-artwork',
];

interface TreeEntry { path: string; type: string; sha: string; size?: number }
interface Tree { tree: TreeEntry[]; truncated: boolean }

/** Resolve a folder path to its tree SHA by walking down from the root. */
async function folderSha(path: string): Promise<string> {
  const parts = path.split('/');
  let sha = 'master';
  for (let i = 0; i < parts.length; i++) {
    const at = parts.slice(0, i).join('/') || 'root';
    const tree = await cachedJson<Tree>(`github/tree-${at.replaceAll('/', '_')}`, () =>
      fetchJson(`${REPO_API}/git/trees/${sha}`) as Promise<Tree>,
    );
    const next = tree.tree.find((e) => e.path === parts[i] && e.type === 'tree');
    if (!next) throw new Error(`Sprite repo folder not found: ${parts.slice(0, i + 1).join('/')}`);
    sha = next.sha;
  }
  return sha;
}

export interface SpriteIndex {
  /** True if the raw URL points at a file that exists in the repo. */
  has(url: string | null | undefined): url is string;
  /** Total bytes of the files we reference, for the size report. */
  size(url: string): number;
}

export async function loadSpriteIndex(): Promise<SpriteIndex> {
  const files = new Map<string, number>();
  for (const folder of FOLDERS) {
    const sha = await folderSha(folder);
    const tree = await cachedJson<Tree>(`github/tree-${folder.replaceAll('/', '_')}-recursive`, () =>
      fetchJson(`${REPO_API}/git/trees/${sha}?recursive=1`) as Promise<Tree>,
    );
    if (tree.truncated) throw new Error(`GitHub truncated the tree listing for ${folder}`);
    for (const e of tree.tree) if (e.type === 'blob') files.set(`${folder}/${e.path}`, e.size ?? 0);
  }
  const key = (url: string) => (url.startsWith(RAW_BASE) ? url.slice(RAW_BASE.length) : url);
  return {
    has: (url): url is string => !!url && files.has(key(url)),
    size: (url) => files.get(key(url)) ?? 0,
  };
}
