import { BUILTIN_SENSITIVE_WORDS } from "./sensitive-words";

/**
 * 敏感词过滤引擎（字典树 / Trie 匹配）
 *
 * 为什么用 Trie：
 * - 匹配复杂度 O(文本长度 × 词条深度)，几百条词库下毫秒级，适合在 API 层逐请求调用
 * - 规避了「先 sort 长词再逐个 indexOf」时短词先命中的问题，命中即最短完整词
 *
 * 调用位置：服务端写入 UGC 的 API（评论 / 投稿 / 个人资料等），命中直接拒绝请求
 */

// 词库全部小写化，匹配时对文本做 toLowerCase，天然覆盖英文大小写变体
const WORDS = BUILTIN_SENSITIVE_WORDS.map((w) => w.toLowerCase()).filter(Boolean);

// 字典树节点：普通键为下一字符，$ 标记"到此处是一个完整敏感词"
type TrieNode = { [ch: string]: TrieNode } & { $?: boolean };

let _trie: TrieNode | null = null;

function buildTrie(): TrieNode {
  const root: TrieNode = {};
  for (const w of WORDS) {
    let node = root;
    for (const ch of w) {
      if (!node[ch]) node[ch] = {};
      node = node[ch];
    }
    node.$ = true;
  }
  return root;
}

function trie(): TrieNode {
  if (!_trie) _trie = buildTrie();
  return _trie;
}

/** 检测文本中的敏感词，返回命中的词列表（去重，按首次出现顺序） */
export function sensitiveCheck(text: string): string[] {
  const t = String(text || "").toLowerCase();
  if (!t) return [];
  const root = trie();
  const hits: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < t.length; i++) {
    let node = root;
    for (let j = i; j < t.length; j++) {
      node = node[t[j]];
      if (!node) break;
      if (node.$) {
        const word = t.slice(i, j + 1);
        if (!seen.has(word)) {
          seen.add(word);
          hits.push(word);
        }
        break; // 同一起点命中最短完整词即可，防止重复收集更长组合
      }
    }
  }
  return hits;
}

/** 快速布尔判断：文本是否包含敏感词 */
export function hasSensitive(text: string): boolean {
  return sensitiveCheck(text).length > 0;
}

/** 将文本中的敏感词替换为 `*`（用于界面脱敏展示；入库一律拒绝，不做替换存储） */
export function sensitiveFilter(text: string): string {
  const t = String(text || "");
  if (!t) return t;
  const tLow = t.toLowerCase();
  const root = trie();
  let out = "";
  let i = 0;
  while (i < tLow.length) {
    let node = root;
    let matched = false;
    let matchedLen = 0;
    for (let j = i; j < tLow.length; j++) {
      node = node[tLow[j]];
      if (!node) break;
      if (node.$) {
        matched = true;
        matchedLen = j - i + 1;
        break;
      }
    }
    if (matched) {
      out += "*".repeat(matchedLen);
      i += matchedLen;
    } else {
      out += t[i];
      i++;
    }
  }
  return out;
}
