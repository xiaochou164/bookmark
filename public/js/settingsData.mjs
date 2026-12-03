export function createSettingsDataController({
  api,
  view,
  byId,
  escapeHtml: esc,
  dataListHtml,
  copyTextToClipboard,
  setStatus,
  writeSettingsOutput,
  confirmSettingsAction,
  loadTokens,
  loadSessions,
  loadCollabShares,
  loadAuditLogs,
  loadPublicLinks,
  loadBackups,
  goLogin
}) {
  function settingsDataListHtml(items, { empty = '暂无数据。' } = {}) {
    return dataListHtml(items, { empty });
  }

  function bindSettingsDataList(root) {
    root?.querySelectorAll('[data-settings-copy]').forEach((button) => {
      button.addEventListener('click', async () => {
        const value = button.getAttribute('data-settings-copy') || '';
        const label = button.getAttribute('data-settings-copy-label') || '内容';
        const ok = await copyTextToClipboard(value).catch(() => false);
        setStatus(ok ? `${label}已复制` : `${label}复制失败`, { error: !ok });
      });
    });
  }

  function renderTokens() {
    writeSettingsOutput('settingsTokenOutput', view.latestPlainToken || '尚未创建 Token。', {
      title: view.latestPlainToken ? '新 Token 已创建（仅展示一次）' : 'Token 状态',
      state: view.latestPlainToken ? 'success' : 'loading',
      rawLabel: '查看 Token 内容'
    });
    const list = byId('settingsTokensList');
    if (!list) return;
    list.innerHTML = settingsDataListHtml((view.tokens || []).map((token) => ({
      title: token.name || 'API Token',
      status: token.revokedAt ? '已吊销' : '有效',
      statusTone: token.revokedAt ? 'danger' : 'success',
      fields: [
        { label: '前缀', value: token.tokenPrefix || '-' },
        { label: '创建时间', value: formatDateTime(token.createdAt) },
        { label: '权限', value: (token.scopes || []).join(', ') || '*' },
        { label: 'Token ID', value: token.id, copy: true }
      ],
      actions: token.revokedAt ? '' : `<button type="button" class="ghost danger" data-revoke-token="${esc(token.id)}">吊销</button>`
    })), { empty: '暂无 API Token。' });
    bindSettingsDataList(list);
    list.querySelectorAll('[data-revoke-token]').forEach((button) => {
      button.addEventListener('click', async () => {
        const tokenId = button.getAttribute('data-revoke-token');
        if (!tokenId) return;
        const ok = await confirmSettingsAction({
          title: '吊销 API Token',
          message: '确认吊销这个 Token？',
          impact: `Token ${tokenId} 将立即失效，依赖它的脚本或扩展请求会失败。`,
          confirmText: '吊销'
        });
        if (!ok) return;
        await api(`/api/auth/tokens/${encodeURIComponent(tokenId)}`, { method: 'DELETE' });
        await loadTokens();
        setStatus('已吊销 Token');
      });
    });
  }

  function renderSessions() {
    const list = byId('settingsSessionsList');
    if (!list) return;
    list.innerHTML = settingsDataListHtml((view.sessions || []).map((session) => {
      const current = String(session.id) === String(view.currentSessionId || '');
      const canRevoke = !session.revokedAt;
      return {
        title: current ? '当前会话' : '会话',
        subtitle: session.userAgent || '（无 User-Agent）',
        status: session.status || (session.revokedAt ? '已吊销' : '有效'),
        statusTone: session.revokedAt ? 'danger' : 'success',
        fields: [
          { label: 'IP', value: session.ip || '-' },
          { label: '最近活跃', value: formatDateTime(session.lastSeenAt) },
          { label: '会话 ID', value: session.id, copy: true }
        ],
        actions: canRevoke ? `<button type="button" class="ghost danger" data-revoke-session="${esc(session.id)}">${current ? '退出此会话' : '吊销'}</button>` : ''
      };
    }), { empty: '暂无会话。' });
    bindSettingsDataList(list);
    list.querySelectorAll('[data-revoke-session]').forEach((button) => {
      button.addEventListener('click', async () => {
        const sessionId = button.getAttribute('data-revoke-session');
        if (!sessionId) return;
        const ok = await confirmSettingsAction({
          title: '吊销登录会话',
          message: '确认吊销这个会话？',
          impact: `会话 ${sessionId} 会立即失效；如果是当前会话，你会被带回登录页。`,
          confirmText: '吊销'
        });
        if (!ok) return;
        await api(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
        if (String(sessionId) === String(view.currentSessionId || '')) {
          goLogin();
          return;
        }
        await loadSessions();
        setStatus('会话已吊销');
      });
    });
  }

  function renderDevices() {
    const list = byId('settingsDevicesList');
    if (!list) return;
    list.innerHTML = settingsDataListHtml((view.devices || []).map((device) => ({
      title: `${device.app || '扩展'} ${device.extensionVersion || device.appVersion || ''}`.trim(),
      status: device.status || '未知',
      statusTone: device.status === 'active' ? 'success' : 'info',
      fields: [
        { label: '平台', value: device.platform || '-' },
        { label: '同步后端', value: device.syncBackend || '-' },
        { label: '最近活跃', value: formatDateTime(device.lastSeenAt) },
        { label: '设备 ID', value: device.deviceId || '', copy: true }
      ]
    })), { empty: '暂无已上报的同步设备。' });
    bindSettingsDataList(list);
  }

  function folderOptionsHtml(items = []) {
    const folders = (items || []).filter((folder) => String(folder.id) !== 'root');
    if (!folders.length) return '<option value="root">根目录</option>';
    return folders
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
      .map((folder) => `<option value="${esc(folder.id)}">${esc(folder.name || '未命名')}</option>`)
      .join('');
  }

  function renderFolderSelectors() {
    const html = folderOptionsHtml(view.folders);
    if (byId('shareFolderSelect')) byId('shareFolderSelect').innerHTML = html;
    if (byId('publicFolderSelect')) byId('publicFolderSelect').innerHTML = html;
  }

  function renderShares() {
    const ownedEl = byId('shareOwnedList');
    const incomingEl = byId('shareIncomingList');
    if (!ownedEl || !incomingEl) return;
    const owned = view.shares?.owned || [];
    const incoming = view.shares?.incoming || [];
    const shareStatus = (share) => (share.status === 'accepted' ? '已接受' : share.status === 'revoked' ? '已撤销' : '待接受');
    const shareTone = (share) => (share.status === 'accepted' ? 'success' : share.status === 'revoked' ? 'danger' : 'warning');
    ownedEl.innerHTML = '<div class="settings-data-list-title muted">我发起的共享</div>' + settingsDataListHtml(owned.map((share) => ({
      title: share.inviteEmail || '未填写邮箱',
      status: shareStatus(share),
      statusTone: shareTone(share),
      fields: [
        { label: '集合', value: share.folderId, copy: true },
        { label: '角色', value: share.role === 'editor' ? '可编辑' : '只读' },
        { label: '共享 ID', value: share.id, copy: true }
      ],
      actions: `<button type="button" class="ghost" data-share-role="${esc(share.id)}">切换角色</button>
        <button type="button" class="ghost danger" data-share-delete="${esc(share.id)}">删除</button>`
    })), { empty: '暂无已创建共享。' });
    incomingEl.innerHTML = '<div class="settings-data-list-title muted">收到的共享</div>' + settingsDataListHtml(incoming.map((share) => ({
      title: share.inviteEmail || '共享邀请',
      status: shareStatus(share),
      statusTone: shareTone(share),
      fields: [
        { label: '集合', value: share.folderId, copy: true },
        { label: '角色', value: share.role === 'editor' ? '可编辑' : '只读' },
        { label: '共享 ID', value: share.id, copy: true }
      ],
      actions: share.status === 'accepted' ? '' : `<button type="button" class="ghost" data-share-accept="${esc(share.id)}">接受</button>`
    })), { empty: '暂无收到的共享。' });
    bindSettingsDataList(ownedEl);
    bindSettingsDataList(incomingEl);
    ownedEl.querySelectorAll('[data-share-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-share-delete');
        if (!id) return;
        const ok = await confirmSettingsAction({
          title: '删除共享邀请',
          message: '确认删除这个共享邀请？',
          impact: `共享邀请 ${id} 会被删除，收件人将无法继续接受该邀请。`,
          confirmText: '删除'
        });
        if (!ok) return;
        await api(`/api/collab/shares/${encodeURIComponent(id)}`, { method: 'DELETE' });
        await loadCollabShares();
        await loadAuditLogs();
        setStatus('共享已删除');
      });
    });
    ownedEl.querySelectorAll('[data-share-role]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-share-role');
        const item = owned.find((share) => String(share.id) === String(id));
        if (!item) return;
        const role = item.role === 'viewer' ? 'editor' : 'viewer';
        await api(`/api/collab/shares/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ role }) });
        await loadCollabShares();
        await loadAuditLogs();
        setStatus('共享已更新');
      });
    });
    incomingEl.querySelectorAll('[data-share-accept]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-share-accept');
        if (!id) return;
        await api(`/api/collab/shares/${encodeURIComponent(id)}/accept`, { method: 'POST', body: JSON.stringify({}) });
        await loadCollabShares();
        await loadAuditLogs();
        setStatus('已接受共享');
      });
    });
  }

  function renderPublicLinks() {
    const list = byId('publicLinksList');
    if (!list) return;
    const items = view.publicLinks || [];
    list.innerHTML = settingsDataListHtml(items.map((item) => {
      const publicUrl = `/public/c/${encodeURIComponent(item.token)}`;
      return {
        title: item.title || '共享集合',
        subtitle: item.description || '',
        status: item.enabled ? '启用' : '停用',
        statusTone: item.enabled ? 'success' : 'warning',
        fields: [
          { label: '公开地址', value: publicUrl, href: publicUrl, copy: true },
          { label: '链接 ID', value: item.id, copy: true }
        ],
        actions: `<button type="button" class="ghost" data-public-toggle="${esc(item.id)}">${item.enabled ? '停用' : '启用'}</button>
          <button type="button" class="ghost danger" data-public-delete="${esc(item.id)}">删除</button>`
      };
    }), { empty: '暂无公开链接。' });
    bindSettingsDataList(list);
    list.querySelectorAll('[data-public-toggle]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-public-toggle');
        const item = items.find((entry) => String(entry.id) === String(id));
        if (!item) return;
        await api(`/api/collab/public-links/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ enabled: !item.enabled })
        });
        await loadPublicLinks();
        await loadAuditLogs();
        setStatus('公开链接已更新');
      });
    });
    list.querySelectorAll('[data-public-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-public-delete');
        if (!id) return;
        const ok = await confirmSettingsAction({
          title: '删除公开链接',
          message: '确认删除这个公开链接？',
          impact: `公开链接 ${id} 会失效，已分享出去的访问地址将无法继续打开。`,
          confirmText: '删除'
        });
        if (!ok) return;
        await api(`/api/collab/public-links/${encodeURIComponent(id)}`, { method: 'DELETE' });
        await loadPublicLinks();
        await loadAuditLogs();
        setStatus('公开链接已删除');
      });
    });
  }

  function renderAuditLogs() {
    const list = byId('auditList');
    if (!list) return;
    const items = view.auditLogs || [];
    list.innerHTML = settingsDataListHtml(items.map((row) => ({
      title: row.action || '-',
      status: formatDateTime(row.createdAt),
      statusTone: 'info',
      fields: [
        { label: '资源类型', value: row.resourceType || '-' },
        { label: '资源 ID', value: row.resourceId || '', copy: true }
      ],
      detailsLabel: '查看 payload',
      details: `<pre class="settings-audit-payload">${esc(JSON.stringify(row.payload || {}, null, 2))}</pre>`
    })), { empty: '暂无审计日志。' });
    bindSettingsDataList(list);
  }

  function renderProduct() {
    if (view.entitlement) {
      byId('productPlanSelect').value = view.entitlement.plan || 'free';
      writeSettingsOutput('productEntitlementOutput', { entitlement: view.entitlement, subscription: view.subscription || null }, { title: '套餐能力' });
    }
    if (view.quota) writeSettingsOutput('quotaOutput', view.quota, { title: '配额状态' });
  }

  function renderBackups() {
    const list = byId('backupList');
    if (!list) return;
    const items = view.backups || [];
    list.innerHTML = settingsDataListHtml(items.map((backup) => ({
      title: backup.id || '备份',
      status: formatDateTime(backup.createdAt),
      statusTone: 'info',
      fields: [
        { label: '备份 ID', value: backup.id, copy: true },
        { label: '下载地址', value: backup.file?.url || '', href: backup.file?.url || '', copy: Boolean(backup.file?.url) }
      ],
      detailsLabel: '查看摘要',
      details: `<pre>${esc(JSON.stringify(backup.summary || {}, null, 2))}</pre>`,
      actions: `<button type="button" class="ghost" data-backup-restore="${esc(backup.id)}">恢复</button>`
    })), { empty: '暂无备份。' });
    bindSettingsDataList(list);
    list.querySelectorAll('[data-backup-restore]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = button.getAttribute('data-backup-restore');
        if (!id) return;
        const ok = await confirmSettingsAction({
          title: '恢复备份',
          message: '确认将该备份恢复到当前账号数据？',
          impact: `备份 ${id} 会写回当前账号数据。恢复前请确认已经了解覆盖范围。`,
          confirmText: '恢复'
        });
        if (!ok) return;
        const out = await api(`/api/product/backups/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({}) });
        setStatus(`备份已恢复：${out?.restored?.id || id}`);
      });
    });
  }

  function formatDateTime(value) {
    return value ? new Date(Number(value)).toLocaleString() : '-';
  }

  return {
    bindSettingsDataList,
    folderOptionsHtml,
    formatDateTime,
    renderAuditLogs,
    renderBackups,
    renderDevices,
    renderFolderSelectors,
    renderProduct,
    renderPublicLinks,
    renderSessions,
    renderShares,
    renderTokens,
    settingsDataListHtml
  };
}
