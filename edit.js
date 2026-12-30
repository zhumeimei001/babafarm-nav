/* 芭芭农场入口导航 —— 编辑模式（后台）
 * 打开 /?edit=1&sharecode=XXX 时启用：页面与访客完全一样，
 * 但点击任意入口 = 编辑它的跳转链接/图标，点击二维码图 = 更换二维码。
 */
(function () {
  'use strict';

  function code() {
    var m = location.search.match(/[?&]sharecode=([^&]+)/);
    return m ? m[1] : '';
  }
  function withCode(path) {
    var c = code();
    return path + (c ? (path.indexOf('?') >= 0 ? '&' : '?') + 'sharecode=' + encodeURIComponent(c) : '');
  }
  var isEdit = /[?&]edit=1\b/.test(location.search);
  window.__EDIT_MODE__ = isEdit;
  if (!isEdit) return;

  // ---------- 通用 UI ----------
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function post(path, obj) {
    return fetch(withCode(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(obj || {})
    }).then(function (r) { return r.json(); });
  }

  // ---------- 顶部编辑模式横幅 ----------
  function addBanner() {
    var bar = el('div', 'edit-banner');
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483000;background:#3e8e41;color:#fff;' +
      'font-size:14px;font-weight:700;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.2)';
    var left = el('span', '', '✎ 编辑模式 · 点入口改链接，点二维码更换');
    left.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';

    var actions = el('span', '');
    actions.style.cssText = 'flex-shrink:0;display:flex;align-items:center;gap:8px;margin-left:10px';

    var sync = el('button', '', '⟳ 立即抓取更新');
    sync.style.cssText = 'background:#ffd54f;color:#5b4300;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer';
    sync.onclick = function () {
      sync.disabled = true;
      var old = sync.textContent;
      sync.textContent = '抓取中…';
      post('/api/edit/sync', {}).then(function (j) {
        sync.disabled = false; sync.textContent = old;
        if (j && j.ok) {
          var changed = j.changed ? '发现新内容，已更新' : '已是最新配置';
          toast('抓取完成：' + changed + '（' + (j.sections || 0) + ' 个板块）');
          if (j.changed) setTimeout(function () { location.reload(); }, 900);
        } else {
          toast('抓取失败，请稍后重试');
        }
      }).catch(function () {
        sync.disabled = false; sync.textContent = old;
        toast('网络错误，抓取失败');
      });
    };

    var exit = el('button', '', '退出');
    exit.style.cssText = 'background:#fff;color:#3e8e41;border:0;border-radius:8px;padding:6px 14px;font-weight:700;cursor:pointer';
    exit.onclick = function () {
      var u = location.pathname + '?sharecode=' + encodeURIComponent(code());
      location.href = u;
    };
    actions.appendChild(sync); actions.appendChild(exit);
    bar.appendChild(left); bar.appendChild(actions);
    document.body.appendChild(bar);
    // 给页面顶部留空间
    var app = document.querySelector('.app') || document.body;
    if (app) app.style.paddingTop = '46px';
  }

  // ---------- 弹窗骨架 ----------
  function modal(title) {
    var mask = el('div', 'edit-mask');
    mask.style.cssText = 'position:fixed;inset:0;z-index:2147483100;background:rgba(0,0,0,.5);display:flex;' +
      'align-items:center;justify-content:center;padding:20px';
    var box = el('div', 'edit-box');
    box.style.cssText = 'width:100%;max-width:420px;background:#fff;border-radius:18px;padding:22px;' +
      'box-shadow:0 16px 50px rgba(0,0,0,.3);max-height:90vh;overflow:auto';
    var h = el('h3', '', title);
    h.style.cssText = 'margin:0 0 16px;font-size:18px;color:#2e4a35;text-align:center';
    box.appendChild(h);
    mask.appendChild(box);
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.remove(); });
    function close() { mask.remove(); }
    return { box: box, close: close };
  }
  function label(text) {
    var l = el('label', '', text);
    l.style.cssText = 'display:block;font-size:13px;color:#556;margin:12px 0 6px;font-weight:600';
    return l;
  }
  function input(value, placeholder) {
    var i = document.createElement('input');
    i.type = 'text'; i.value = value || ''; i.placeholder = placeholder || '';
    i.style.cssText = 'width:100%;padding:11px 12px;border:1px solid #cdd8c8;border-radius:10px;font-size:14px;box-sizing:border-box';
    return i;
  }
  function button(text, primary) {
    var b = el('button', '', text);
    b.style.cssText = 'width:100%;padding:12px;border:0;border-radius:10px;font-size:15px;font-weight:700;cursor:pointer;' +
      (primary ? 'background:#3e8e41;color:#fff' : 'background:#eef4ec;color:#3e8e41;margin-top:8px');
    return b;
  }
  function toast(msg) {
    var t = el('div', '', msg);
    t.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%);z-index:2147483200;' +
      'background:rgba(0,0,0,.82);color:#fff;padding:10px 18px;border-radius:20px;font-size:14px';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 1800);
  }
  function readFile(file, cb) {
    var r = new FileReader();
    r.onload = function () { cb(String(r.result)); };
    r.readAsDataURL(file);
  }

  // ---------- 入口编辑器 ----------
  window.__openEdit = function (entry) {
    if (!entry || !entry.id) { toast('该入口暂不可编辑'); return; }
    var m = modal('编辑入口');
    var nameI = input(entry.name || '', '入口名称');
    var urlI = input(entry.url || '', '跳转链接（淘宝/天猫 App 唤起地址）');
    var iconI = input(entry.icon || '', '图标：emoji / 图片地址 / data:');

    m.box.appendChild(label('入口名称')); m.box.appendChild(nameI);
    m.box.appendChild(label('跳转链接')); m.box.appendChild(urlI);
    var hint = el('div', '', '提示：修改后，访客点击此入口将跳转到新链接');
    hint.style.cssText = 'font-size:12px;color:#889;margin:6px 0';
    m.box.appendChild(hint);
    m.box.appendChild(label('图标 / 二维码（可上传图片）'));
    m.box.appendChild(iconI);

    var file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*';
    file.style.cssText = 'width:100%;margin:8px 0;font-size:13px';
    file.onchange = function () {
      if (file.files && file.files[0]) readFile(file.files[0], function (d) { iconI.value = d; });
    };
    m.box.appendChild(file);

    var save = button('保存修改', true);
    save.onclick = function () {
      var url = urlI.value.trim();
      if (!url) { toast('跳转链接不能为空'); return; }
      save.disabled = true; save.textContent = '保存中…';
      post('/api/edit/save', { id: entry.id, name: nameI.value.trim(), url: url, icon: iconI.value.trim() })
        .then(function (j) {
          if (j && j.ok) { toast('已保存，访客页面将自动更新'); }
          else toast('保存失败');
          m.close();
        }).catch(function () { toast('网络错误'); save.disabled = false; save.textContent = '保存修改'; });
    };
    m.box.appendChild(save);

    var reset = button('恢复此入口为原站默认', false);
    reset.onclick = function () {
      post('/api/edit/remove', { id: entry.id }).then(function () {
        toast('已恢复默认，页面即将刷新');
        setTimeout(function () { location.reload(); }, 800);
      });
    };
    m.box.appendChild(reset);

    var cancel = button('取消', false);
    cancel.onclick = m.close;
    m.box.appendChild(cancel);
  };

  // ---------- 二维码编辑器（点击展示图） ----------
  function openQrEditor() {
    var m = modal('更换二维码');
    var cur = el('img');
    cur.style.cssText = 'display:block;max-width:100%;max-height:240px;margin:0 auto 10px;border-radius:8px';
    post('/api/qr', {}).then(function (j) { if (j && j.qr) cur.src = j.qr; });
    m.box.appendChild(cur);
    var urlI = input('', '图片链接（可选）');
    var hint = el('div', '', '上传新二维码图片，或粘贴图片链接；访客页面会自动更新');
    hint.style.cssText = 'font-size:12px;color:#889;margin:6px 0';
    m.box.appendChild(hint);

    var file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*';
    file.style.cssText = 'width:100%;margin:8px 0;font-size:13px';
    var qrValue = '';
    file.onchange = function () {
      if (file.files && file.files[0]) readFile(file.files[0], function (d) { qrValue = d; cur.src = d; });
    };
    m.box.appendChild(file);
    m.box.appendChild(label('或粘贴图片链接')); m.box.appendChild(urlI);

    function doSave(data) {
      if (!data) { toast('请先选择图片或填写链接'); return; }
      post('/api/admin/qr', { qr: data }).then(function (j) {
        if (j && j.ok) { toast('二维码已更换'); m.close(); }
        else toast('保存失败：' + ((j && j.error) || ''));
      });
    }
    var save = button('保存二维码', true);
    save.onclick = function () {
      var data = qrValue || urlI.value.trim();
      // 链接转 dataURL 避免跨域失效
      if (!qrValue && /^https?:\/\//i.test(data)) {
        var img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = function () {
          var cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
          cv.getContext('2d').drawImage(img, 0, 0); doSave(cv.toDataURL('image/png'));
        };
        img.onerror = function () { doSave(data); };
        img.src = data;
      } else doSave(data);
    };
    m.box.appendChild(save);

    var reset = button('恢复默认大鹅二维码', false);
    reset.onclick = function () {
      post('/api/admin/reset', {}).then(function () { toast('已恢复默认二维码'); m.close(); });
    };
    m.box.appendChild(reset);
    var cancel = button('取消', false);
    cancel.onclick = m.close;
    m.box.appendChild(cancel);
  }

  // 点击展示图（二维码）进入二维码编辑：事件捕获，阻止冒泡
  document.addEventListener('click', function (e) {
    var img = e.target.closest && e.target.closest('.showcase-image img, .showcase-image');
    if (img) {
      e.preventDefault(); e.stopPropagation();
      openQrEditor();
    }
  }, true);

  // ---------- 启动 ----------
  function boot() {
    addBanner();
    // 若 __openEdit 尚未被 app.js 用到也没关系，app.js 里已加胶水
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
