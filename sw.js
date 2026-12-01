// NYKインフォメーションの通知（Web Push）
// サーバーからは「合図」だけが届く（中身なし）。合図が来たら、かぎを付けてサーバーに最新のお知らせを聞き、通知に出す。
// かぎ・窓口は info.html が Cache（nyk-push）に入れておく。このファイルに秘密は書かない（公開リポジトリ）。
const SEEN_MAX = 50;
async function cacheText(name) {
  try { const c = await caches.open('nyk-push'); const r = await c.match(name); return r ? await r.text() : ''; } catch (e) { return ''; }
}
async function seenList() { try { return JSON.parse(await cacheText('seen') || '[]'); } catch (e) { return []; } }
async function saveSeen(list) { try { const c = await caches.open('nyk-push'); await c.put('seen', new Response(JSON.stringify(list.slice(-SEEN_MAX)))); } catch (e) {} }
async function setBadge(n) {
  try { const c = await caches.open('nyk-push'); await c.put('badge', new Response(String(n))); } catch (e) {}
  try { if (n > 0 && self.navigator.setAppBadge) { await self.navigator.setAppBadge(n); } else if (self.navigator.clearAppBadge) { await self.navigator.clearAppBadge(); } } catch (e) {}
}
async function onPush() {
  const key = await cacheText('key'), api = await cacheText('api');
  let list = [];
  try {
    const sub = await self.registration.pushManager.getSubscription();
    const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'pushInbox', args: [key, sub ? sub.endpoint : ''] }) });
    const j = await r.json(); if (j && j.r) { list = j.r; }
  } catch (e) {}
  const seen = await seenList(), fresh = list.filter(function (m) { return seen.indexOf(m.id) < 0; });
  const show = fresh.length ? fresh.reverse() : list.slice(0, 1);
  if (!show.length) {
    // 中身が読めなかったときも何か出す（iPhone は合図のたびに通知を出す決まり）
    return self.registration.showNotification('NYKインフォメーション', { body: 'お知らせがあります。開いて確かめてください', tag: 'nyk-generic', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: 'info.html' } });
  }
  await saveSeen(seen.concat(show.map(function (m) { return m.id; })));
  // ホーム画面のアイコンに、まだ見ていない通知の数を出す（アプリを開くと 0 に戻す）
  if (fresh.length) { await setBadge((+(await cacheText('badge')) || 0) + fresh.length); }
  return Promise.all(show.map(function (m) {
    return self.registration.showNotification(m.title || 'NYKインフォメーション', { body: m.body || '', tag: m.kind === 'ty' ? 'nyk-ty' : 'nyk-' + m.id, renotify: m.kind === 'ty', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: m.url || 'info.html' } });
  }));
}
self.addEventListener('push', function (e) { e.waitUntil(onPush()); });
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(setBadge(0));
  const url = new URL((e.notification.data && e.notification.data.url) || 'info.html', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (ws) {
    // 通知の開く場所に ?go=rec などが付いていたら、開いているアプリにも伝える（鶏もも解凍記録のページへ）
    const go = new URL(url).searchParams.get('go');
    for (const w of ws) { if (w.url.indexOf('info.html') >= 0 && 'focus' in w) { if (go) { w.postMessage({ nykGo: go }); } return w.focus(); } }
    return clients.openWindow(url);
  }));
});
// アプリのページ（info.html）を開くときは、毎回サーバーに新しい版があるか確かめる（GitHub Pages はスマホに10分持たせるため、改修がすぐ届かない）
//  変わっていなければ「304」ですぐ返るので遅くならない。電波が無い時はいつも通り（スマホに残っている分）
self.addEventListener('fetch', function (e) {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') { return; }
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || !/\/(info|tenryu)\.html$/.test(u.pathname)) { return; }   // 注文タブの中の天柳事業所管理も
  e.respondWith(fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }).catch(function () { return fetch(r); }));
});
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
