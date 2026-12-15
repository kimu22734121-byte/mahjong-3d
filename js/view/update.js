// Windows版だけ：起動時に新しいバージョンが見つかったら、画面上部にお知らせを出す。
// 「更新する」→ ダウンロード（進み具合を表示）→「再起動して更新」でインストールして起動し直す。
const $ = (s) => document.querySelector(s);

export function setupUpdateBar(desktop) {
  if (!desktop || !desktop.onUpdate) return;
  const bar = $('#update-bar');
  const title = bar.querySelector('.update-title');
  const sub = bar.querySelector('.update-sub');
  const progress = bar.querySelector('.update-progress');
  const fill = progress.querySelector('i');
  const go = $('#btn-update');
  const later = $('#btn-update-later');
  let dismissed = false;

  function render(st) {
    if (!st) return;
    const show = ['available', 'downloading', 'downloaded', 'installing', 'error'].includes(st.status);
    // 「あとで」を押したあとも、ダウンロード中・完了の知らせは出す
    if (!show || (dismissed && st.status === 'available')) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    bar.dataset.status = st.status;
    progress.classList.toggle('hidden', st.status !== 'downloading');
    go.classList.remove('hidden');
    go.disabled = false;
    later.classList.remove('hidden');
    const ver = st.version ? `v${st.version}` : '';
    if (st.status === 'available') {
      title.textContent = `新しいバージョン（${ver}）があります`;
      sub.textContent = `いまのバージョン：v${st.current}`;
      go.textContent = '更新する';
    } else if (st.status === 'downloading') {
      title.textContent = `${ver} をダウンロードしています… ${st.percent || 0}%`;
      sub.textContent = 'そのまま遊んでいてかまいません';
      fill.style.width = `${st.percent || 0}%`;
      go.classList.add('hidden');
      later.classList.add('hidden');
    } else if (st.status === 'downloaded') {
      title.textContent = `${ver} の準備ができました`;
      sub.textContent = '再起動すると更新されます（対局中なら、その局の始めから「つづきから」で再開できます）';
      go.textContent = '再起動して更新';
      later.textContent = 'あとで';
    } else if (st.status === 'installing') {
      title.textContent = '更新しています…';
      sub.textContent = 'まもなく再起動します';
      go.classList.add('hidden');
      later.classList.add('hidden');
    } else if (st.status === 'error') {
      title.textContent = st.message || '更新できませんでした';
      sub.textContent = 'ネットの接続を確かめて、もう一度お試しください';
      go.textContent = 'もう一度';
    }
  }

  go.addEventListener('click', () => {
    const s = bar.dataset.status;
    go.disabled = true;
    if (s === 'downloaded') desktop.installUpdate();
    else desktop.downloadUpdate();
  });
  later.addEventListener('click', () => {
    dismissed = true;
    bar.classList.add('hidden');
  });

  desktop.onUpdate((st) => {
    if (st.status === 'downloaded' || st.status === 'error') dismissed = false;
    render(st);
  });
  desktop.getUpdateState().then(render).catch(() => {});
}
