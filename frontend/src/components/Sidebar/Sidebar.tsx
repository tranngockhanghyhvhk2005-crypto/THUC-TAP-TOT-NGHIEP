import { useMemo, useState } from 'react';

import { CiTrash } from 'react-icons/ci';
import { GoPlus } from 'react-icons/go';
import { HiOutlineDotsHorizontal, HiOutlinePencil } from 'react-icons/hi';
import { IoIosSearch } from 'react-icons/io';
import { TbPin, TbPinnedOff } from 'react-icons/tb';
import { useAuth } from '../../hooks/useAuth';
import { useChat } from '../../hooks/useChat';
import { SearchModal } from './SearchModal';
import styles from './Sidebar.module.css';
import { SidebarHeader } from './SidebarHeader';
import { UserMenu } from './UserMenu';

function groupLabel(date: Date): string {
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startOfThat = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.floor((startOfToday.getTime() - startOfThat.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 7) return `${diffDays} ngày trước`;
  return date.toLocaleDateString('vi-VN');
}

function startOfDayKey(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export const Sidebar = () => {
  const { user, logout } = useAuth();
  const {
    history,
    selectedHistoryId,
    loadHistorySession,
    startNewChat,
    renameHistory,
    togglePinHistory,
    deleteHistory
  } = useChat();
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [menuForId, setMenuForId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);

  const pinnedItems = useMemo(
    () => history.filter((h) => h.pinned === true),
    [history]
  );

  const grouped = useMemo(() => {
    // Lọc ra các items không được ghim
    const unpinnedItems = history.filter((x) => x.pinned !== true);
    
    // Group theo ngày hoạt động gần nhất (updatedAt) để tránh tách "Hôm nay"
    // (ví dụ chat tạo 5 ngày trước nhưng chat lại hôm nay => phải nằm trong "Hôm nay")
    const map = new Map<number, { label: string; items: typeof history }>();

    for (const h of unpinnedItems) {
      const activity = new Date(h.updatedAt || h.createdAt);
      const key = startOfDayKey(activity);
      const label = groupLabel(new Date(key));
      const existing = map.get(key);
      if (existing) {
        existing.items.push(h);
      } else {
        map.set(key, { label, items: [h] });
      }
    }

    // Sort group keys (mới nhất trước)
    const keys = Array.from(map.keys()).sort((a, b) => b - a);
    return keys.map((k, idx) => ({
      key: `group-${k}-${idx}`,
      label: map.get(k)!.label,
      items: map.get(k)!.items,
    }));
  }, [history]);

  const chatTitle = (item: (typeof history)[number]) => {
    const fromTitle = item.title?.trim();
    if (fromTitle) return fromTitle;
    const first =
      item.messages?.find((m) => m.role === 'user')?.content || item.messages?.[0]?.content;
    const raw = (first || 'Cuộc trò chuyện').trim();
    return raw.length > 40 ? `${raw.slice(0, 40)}…` : raw;
  };

  const displayName = () => {
    if (!user) return 'User';
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    return name || user.email?.split('@')[0] || 'User';
  };

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}>
      <SidebarHeader collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />

      <div className={styles.actionGroup}>
        <button className={styles.actionBtn} onClick={startNewChat} title="Đoạn chat mới">
          <span className={styles.actionIcon}><GoPlus /></span>
          {!collapsed && <span>Đoạn chat mới</span>}
        </button>

        <button
          className={styles.actionBtn}
          onClick={() => setSearchOpen(true)}
          title="Tìm kiếm đoạn chat"
        >
          <span className={styles.actionIcon}><IoIosSearch /></span>
          {!collapsed && <span>Tìm kiếm đoạn chat</span>}
          </button>
      </div>

      <div className={styles.historyList}>
        {history.length === 0 ? (
          <div className={styles.emptyState}>{collapsed ? '…' : 'Chưa có đoạn chat'}</div>
        ) : (
          <>
            {pinnedItems.length > 0 && (
              <div className={styles.group}>
                {!collapsed && <div className={styles.groupLabel}>Đã ghim</div>}
                {pinnedItems.map((item) => (
                  <div key={item.id} className={styles.historyRow}>
            <button
              onClick={() => loadHistorySession(item.id)}
                      className={`${styles.historyItem} ${selectedHistoryId === item.id ? styles.active : ''}`}
                      title={chatTitle(item)}
                    >
                      {!collapsed ? (
                        editingId === item.id ? (
                          <input
                            className={styles.renameInput}
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={async (e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const next = editingValue.trim();
                                if (next) await renameHistory(item.id, next);
                                setEditingId(null);
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingId(null);
                              }
                            }}
                            onBlur={async () => {
                              const next = editingValue.trim();
                              if (next && next !== chatTitle(item)) {
                                await renameHistory(item.id, next);
                              }
                              setEditingId(null);
                            }}
                          />
                        ) : (
                          chatTitle(item)
                        )
                      ) : (
                        '•'
                      )}
                    </button>

                    {!collapsed && (
                      <div className={styles.rowActions}>
                        <span className={styles.pinOutside} aria-label="Đã ghim" title="Đã ghim">
                          <TbPin size={16} />
              </span>
                        <button
                          className={`${styles.itemMenuBtn} ${menuForId === item.id ? styles.itemMenuBtnActive : ''}`}
                          onClick={() => setMenuForId((prev) => (prev === item.id ? null : item.id))}
                        >
                          <HiOutlineDotsHorizontal size={16} />
                        </button>
                      </div>
                    )}

                    {menuForId === item.id && (
                      <div className={styles.itemMenu}>
                        <button
                          className={styles.itemMenuEntry}
                          onClick={async () => {
                            setEditingId(item.id);
                            setEditingValue(chatTitle(item));
                            setMenuForId(null);
                          }}
                        >
                          <HiOutlinePencil size={16} />
                          <span>Đổi tên</span>
                        </button>
                        <button
                          className={styles.itemMenuEntry}
                          onClick={async () => {
                            setMenuForId(null);
                            await togglePinHistory(item.id, false);
                          }}
                        >
                          <TbPinnedOff size={16} />
                          <span>Bỏ ghim đoạn chat</span>
                        </button>
                        <button
                          className={styles.itemMenuEntryDanger}
                          onClick={() => {
                            setMenuForId(null);
                            setDeleteTarget({ id: item.id, title: chatTitle(item) });
                          }}
                        >
                          <CiTrash size={16} />
                          <span>Xóa</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {grouped.map(({ label, items, key }) => (
              <div key={key} className={styles.group}>
                {!collapsed && <div className={styles.groupLabel}>{label}</div>}
                {items.map((item) => (
                  <div key={item.id} className={styles.historyRow}>
                    <button
                      onClick={() => loadHistorySession(item.id)}
                      className={`${styles.historyItem} ${selectedHistoryId === item.id ? styles.active : ''}`}
                      title={chatTitle(item)}
                    >
                      {!collapsed ? (
                        editingId === item.id ? (
                          <input
                            className={styles.renameInput}
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={async (e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const next = editingValue.trim();
                                if (next) await renameHistory(item.id, next);
                                setEditingId(null);
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingId(null);
                              }
                            }}
                            onBlur={async () => {
                              const next = editingValue.trim();
                              if (next && next !== chatTitle(item)) {
                                await renameHistory(item.id, next);
                              }
                              setEditingId(null);
                            }}
                          />
                        ) : (
                          chatTitle(item)
                        )
                      ) : (
                        '•'
                      )}
                    </button>

                    {!collapsed && (
                      <div className={styles.rowActions}>
                        {item.pinned && (
                          <span className={styles.pinOutside} aria-label="Đã ghim" title="Đã ghim">
                            <TbPin size={16} />
              </span>
                        )}
                        <button
                          className={`${styles.itemMenuBtn} ${menuForId === item.id ? styles.itemMenuBtnActive : ''}`}
                          onClick={() => setMenuForId((prev) => (prev === item.id ? null : item.id))}
                        >
                          <HiOutlineDotsHorizontal size={16} />
                        </button>
                      </div>
                    )}

                    {menuForId === item.id && (
                      <div className={styles.itemMenu}>
                        <button
                          className={styles.itemMenuEntry}
                          onClick={async () => {
                            setEditingId(item.id);
                            setEditingValue(chatTitle(item));
                            setMenuForId(null);
                          }}
                        >
                          <HiOutlinePencil size={16} />
                          <span>Đổi tên</span>
                        </button>
                        <button
                          className={styles.itemMenuEntry}
                          onClick={async () => {
                            await togglePinHistory(item.id, !item.pinned);
                            setMenuForId(null);
                          }}
                        >
                          {item.pinned ? <TbPinnedOff size={16} /> : <TbPin size={16} />}
                          <span>{item.pinned ? 'Bỏ ghim đoạn chat' : 'Ghim'}</span>
                        </button>
                        <button
                          className={styles.itemMenuEntryDanger}
                          onClick={() => {
                            setMenuForId(null);
                            setDeleteTarget({ id: item.id, title: chatTitle(item) });
                          }}
                        >
                          <CiTrash size={16} />
                          <span>Xóa</span>
            </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </div>

      {deleteTarget && (
        <div className={styles.confirmOverlay} role="dialog" aria-modal="true" onClick={() => setDeleteTarget(null)}>
          <div className={styles.confirmCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.confirmTitle}>Xóa đoạn chat?</div>
            <div className={styles.confirmDesc}>
              Hành động này sẽ xóa <span className={styles.confirmChatName}>{deleteTarget.title}</span>.
            </div>
            <div className={styles.confirmActions}>
              <button className={styles.confirmCancel} onClick={() => setDeleteTarget(null)}>
                Hủy bỏ
              </button>
              <button
                className={styles.confirmDelete}
                onClick={async () => {
                  await deleteHistory(deleteTarget.id);
                  setDeleteTarget(null);
                }}
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {user && (
        <div className={styles.userBar}>
          <button
            className={styles.userBtn}
            onClick={() => setUserMenuOpen(true)}
            title={user.email || 'Người dùng'}
          >
            <div className={styles.avatar}>
              {(user.email || '?').slice(0, 1).toUpperCase()}
            </div>
            {!collapsed && (
              <div className={styles.userInfo}>
                <div className={styles.userName}>{displayName()}</div>
                <div className={styles.userEmail}>{user.email || 'Chưa có email'}</div>
              </div>
            )}
          </button>
        </div>
      )}

      <SearchModal
        open={searchOpen}
        history={history}
        onClose={() => setSearchOpen(false)}
        onNewChat={() => {
          startNewChat();
          setSearchOpen(false);
        }}
        onPick={(id) => loadHistorySession(id)}
      />

      {user && (
        <UserMenu
          open={userMenuOpen}
          user={user}
          onClose={() => setUserMenuOpen(false)}
          onLogout={() => {
            setUserMenuOpen(false);
            logout();
          }}
        />
      )}
    </aside>
  );
};
