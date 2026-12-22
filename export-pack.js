// Posting pack text: title options, caption, hashtags, pinned comment.
export function makeExportPack({ title = '', script = '' } = {}) {
  const clean = title.trim() || 'In This Town, Something Strange Happens';
  const rule = script.split(/(?<=[.!?])\s+/)[0]?.trim() || clean;
  return [
    `TITLE (pick one)`,
    `1. ${clean}`,
    `2. ${rule}`,
    `3. Wait for the ending… ${clean}`,
    ``,
    `CAPTION`,
    `${rule} What would YOUR town rule be?`,
    ``,
    `HASHTAGS`,
    `#roblox #robloxshorts #storytime #animation #funny #shorts #fyp`,
    ``,
    `PINNED COMMENT`,
    `What would YOUR town rule be? Wrong answers only 👇`,
    ``,
    `SCRIPT`,
    script.trim()
  ].join('\n');
}
