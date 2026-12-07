
// link/*.txt の URL を検査し、切れているリンク・重複リンクを表示・削除する
//
// node check-links.mjs
//   検査して対話的に削除を選択
//
// node check-links.mjs --yes
//   問題のあるリンクをすべて削除
//
// node check-links.mjs --timeout=8000 --concurrency=12
//   タイムアウト・並列数を指定
//
// node check-links.mjs --only=github,blog
//   github.txt と blog.txt のみ検査
//
// node check-links.mjs --dir=links
//   対象ディレクトリを指定

import {
  readFileSync,
  writeFileSync,
  readdirSync,
} from 'node:fs';

import { basename, join } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const args = process.argv.slice(2);

const flag = (name) => args.includes(`--${name}`);

const value = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const TIMEOUT_MS = Number(value('timeout', 10000));
const CONCURRENCY = Math.max(1, Number(value('concurrency', 50)));
const AUTO_DELETE = flag('yes') || flag('delete');

const ONLY =
  value('only', null)
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) || null;

const DIRECTORY = value('dir', 'link');

// 色設定
const COLOR = output.isTTY && !process.env.NO_COLOR;

const paint = (code, text) =>
  COLOR ? `\x1b[${code}m${text}\x1b[0m` : text;

const green = (t) => paint('32', t);
const red = (t) => paint('31', t);
const yellow = (t) => paint('33', t);
const dim = (t) => paint('2', t);
const bold = (t) => paint('1', t);

// ステータス
const STATUS_ORDER = {
  dead: 0,
  duplicate: 1,
  blocked: 2,
  error: 3,
  ok: 4,
};

const STATUS_LABEL = {
  dead: 'DEAD',
  duplicate: 'DUPLICATE',
  blocked: 'BLOCKED',
  error: 'ERROR',
  ok: 'OK',
};

const STATUS_COLOR = {
  dead: red,
  duplicate: yellow,
  blocked: yellow,
  error: yellow,
  ok: green,
};

/** HTTP ステータスを分類する */
function classify(status) {
  if (status >= 200 && status < 400) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  if (status === 401 || status === 403 || status === 429) return 'blocked';
  return 'error';
}

/** 1つの URL を検査する（タイムアウト時1回だけ再試行） */
async function checkUrl(url, attempt = 0) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    TIMEOUT_MS,
  );

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    try {
      await response.body?.cancel();
    } catch {
      // 本文は不要
    }

    return {
      status: classify(response.status),
      code: response.status,
    };
  } catch (error) {
    const isTimeout = error.name === 'AbortError';

    if (attempt === 0 && isTimeout) {
      return checkUrl(url, 1);
    }

    return {
      status: 'error',
      code: 0,
      reason: isTimeout
        ? 'timeout'
        : error.cause?.code || error.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 配列を並列数制限付きで処理する */
async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await worker(items[index], index);
      }
    },
  );

  await Promise.all(runners);

  return results;
}

/** ファイルを読み込む */
function loadFiles() {
  return readdirSync(DIRECTORY)
    .filter((name) => name.endsWith('.txt'))
    .filter(
      (name) =>
        !ONLY || ONLY.includes(basename(name, '.txt')),
    )
    .sort()
    .map((name) => {
      const path = join(DIRECTORY, name);
      const lines = readFileSync(path, 'utf8').split(/\r?\n/);

      const entries = lines
        .map((line, index) => ({
          line: line.trim(),
          index,
        }))
        .filter(
          ({ line }) =>
            line && !line.startsWith('#'),
        );

      return {
        name,
        path,
        lines,
        entries,
      };
    });
}

/**
 * ファイル横断で URL の重複を検出する
 * 最初に登場した URL を残し、2件目以降を重複扱いにする
 */
function findDuplicates(all) {
  const seen = new Map();

  for (const entry of all) {
    const url = entry.line;

    if (seen.has(url)) {
      entry.isDuplicate = true;
      entry.duplicateOf = seen.get(url);
    } else {
      entry.isDuplicate = false;

      seen.set(url, {
        file: entry.file.name,
        index: entry.index,
      });
    }
  }
}

/** メイン処理 */
async function main() {
  const files = loadFiles();

  if (files.length === 0) {
    console.log('検査対象の *.txt が見つかりません。');
    return;
  }

  // 全 URL をまとめる
  const all = files.flatMap((file) =>
    file.entries.map((entry) => ({
      ...entry,
      file,
    })),
  );

  // 重複チェック
  findDuplicates(all);

  // 重複を除いた URL だけ HTTP 検査する
  const uniqueUrls = [
    ...new Set(all.map((entry) => entry.line)),
  ];

  console.log(
    `${bold('リンクチェック')}  ` +
    `${uniqueUrls.length} URL / ${files.length} ファイル  ` +
    `${dim(`timeout=${TIMEOUT_MS}ms concurrency=${CONCURRENCY}`)}\n`,
  );

  // URL 検査
  const cache = new Map();
  let done = 0;

  await mapPool(
    uniqueUrls,
    CONCURRENCY,
    async (url) => {
      const result = await checkUrl(url);

      cache.set(url, result);

      done++;

      process.stderr.write(
        `\r検査中… ${done}/${uniqueUrls.length}`,
      );

      return result;
    },
  );

  process.stderr.write(
    '\r' + ' '.repeat(32) + '\r',
  );

  // ファイル単位で結果をまとめる
  const summary = new Map();

  for (const file of files) {
    const rows = file.entries.map((entry) => {
      const original = all.find(
        (item) =>
          item.file === file &&
          item.index === entry.index,
      );

      const result = cache.get(entry.line);

      return {
        ...entry,
        ...result,
        isDuplicate: original.isDuplicate,
        duplicateOf: original.duplicateOf,

        // HTTP 検査結果を優先し、正常な URL の重複だけ DUPLICATE にする
        status:
          result.status === 'ok' && original.isDuplicate
            ? 'duplicate'
            : result.status,
      };
    });

    summary.set(file, rows);
  }

  // 結果表示
  let problemCount = 0;

  for (const [file, rows] of summary) {
    const counts = {
      ok: 0,
      dead: 0,
      duplicate: 0,
      blocked: 0,
      error: 0,
    };

    rows.forEach((row) => counts[row.status]++);

    problemCount += rows.length - counts.ok;

    console.log(
      `\n${bold(file.name)}  ` +
      `${green(`${counts.ok} OK`)}  ` +
      `${red(`${counts.dead} dead`)}  ` +
      `${yellow(`${counts.duplicate} duplicate`)}  ` +
      `${yellow(`${counts.blocked} blocked`)}  ` +
      `${yellow(`${counts.error} error`)}`,
    );

    rows
      .filter((row) => row.status !== 'ok')
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] -
          STATUS_ORDER[b.status],
      )
      .forEach((row) => {
        const code =
          row.reason || String(row.code || '');

        console.log(
          `  ${STATUS_COLOR[row.status](
            STATUS_LABEL[row.status].padEnd(10),
          )} ${String(code).padEnd(8)} ${row.line}`,
        );

        // 重複元の表示
        if (row.status === 'duplicate') {
          console.log(
            `    ${dim(
              `→ 最初の登録: ${row.duplicateOf.file}`,
            )}`,
          );
        }
      });
  }

  // 問題がない場合
  if (problemCount === 0) {
    console.log(
      `\n${green('すべてのリンクが有効です。')}`,
    );
    return;
  }

  console.log(
    `\n${yellow(`${problemCount} 件のリンクに問題があります。`)}`,
  );

  // 削除対象を決める
  const toDelete = new Set();

  const problems = [...summary].flatMap(
    ([file, rows]) =>
      rows
        .filter((row) => row.status !== 'ok')
        .map((row) => ({
          file,
          row,
        })),
  );

  if (AUTO_DELETE) {
    problems.forEach(({ file, row }) => {
      toDelete.add(`${file.path}:${row.index}`);
    });

    console.log(
      dim('--yes が指定されたため、問題のあるリンクをすべて削除します。'),
    );
  } else if (input.isTTY) {
    const rl = readline.createInterface({
      input,
      output,
    });

    const ask = async (question) =>
      (
        await rl.question(question)
      ).trim().toLowerCase();

    let deleteRest = false;

    try {
      for (let i = 0; i < problems.length; i++) {
        const { file, row } = problems[i];

        if (deleteRest) {
          toDelete.add(`${file.path}:${row.index}`);
          continue;
        }

        const label = STATUS_COLOR[row.status](
          `[${STATUS_LABEL[row.status]}]`,
        );

        const answer = await ask(
          `  ${label} ${row.line}\n` +
          `    ${dim(
            `${file.name} / ${i + 1}/${problems.length}`,
          )}  削除しますか? [y]es / [n]o / [a]ll / [q]uit: `,
        );

        if (answer === 'a') {
          deleteRest = true;
          toDelete.add(`${file.path}:${row.index}`);
        } else if (answer === 'y') {
          toDelete.add(`${file.path}:${row.index}`);
        } else if (answer === 'q') {
          console.log(dim('残りは保持します。'));
          break;
        }
      }
    } finally {
      rl.close();
    }
  } else {
    console.log(
      dim(
        '対話モードではないため削除しません。削除するには --yes を付けて再実行してください。',
      ),
    );
  }

  // 削除対象がない場合
  if (toDelete.size === 0) {
    console.log('リンクは削除されませんでした。');
    return;
  }

  // ファイルを書き換える
  let removed = 0;

  for (const file of files) {
    const kept = file.lines.filter(
      (_, index) =>
        !toDelete.has(`${file.path}:${index}`),
    );

    if (kept.length === file.lines.length) {
      continue;
    }

    const next = kept.join('\n');

    writeFileSync(file.path, next);

    const count =
      file.lines.length - kept.length;

    removed += count;

    console.log(
      `${green('削除')} ${file.name}: ${count} 件`,
    );
  }

  console.log(
    `\n${green(`${removed} 件のリンクを削除しました。`)}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
