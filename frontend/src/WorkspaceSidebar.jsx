/**
 * WorkspaceSidebar.jsx
 * --------------------
 * Snow UI Kit inspired left navigation rail with adaptive frosted translucency,
 * grouped repository accordions, nested thread trees, and smooth collapse/expand.
 */
import { useState, useEffect, useRef } from "react";

function repoShortName(url) {
  const parts = url.replace(/\.git$/, "").split("/").filter(Boolean);
  const owner = parts[parts.length - 2] || "";
  const name = parts[parts.length - 1] || url;
  return { owner, name };
}

// ── Rename Input — isolated component so parent re-renders don't overwrite typing ──
function RenameInput({ thread, onSave, onCancel }) {
  const [draft, setDraft] = useState(thread.title);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSave = () => {
    const title = draft.trim();
    if (title && title !== thread.title) {
      onSave(thread.id, title);
    }
    onCancel();
  };

  return (
    <div className="py-1 relative z-10">
      <input
        ref={inputRef}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter") handleSave();
          if (e.key === "Escape") onCancel();
        }}
        onBlur={handleSave}
        className="w-full bg-[var(--bg-subtle)] border border-[var(--accent-border)] rounded-lg px-2.5 py-1 text-primary font-body text-[12px] font-medium focus:outline-none focus:border-[var(--accent)]"
        aria-label="Rename thread"
      />
    </div>
  );
}

export default function WorkspaceSidebar({
  currentRepoUrl,
  currentThreadId,
  onSelectRepo,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onRenameThread,
  onReset,
  threads,
  repositories,
  loadingThreads,
  isRepoSwitching,
  collapsed,
  onToggle,
}) {
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [expandedRepo, setExpandedRepo] = useState(currentRepoUrl);

  useEffect(() => {
    setExpandedRepo(currentRepoUrl);
  }, [currentRepoUrl]);

  const ease = "cubic-bezier(0.22, 1, 0.36, 1)";

  return (
    <aside
      className="relative flex-shrink-0 h-full snow-rail border rounded-3xl overflow-hidden z-20"
      style={{
        width: collapsed ? 64 : 240,
        minWidth: collapsed ? 64 : 240,
        borderColor: "var(--snow-border)",
        transition: `width 320ms ${ease}, min-width 320ms ${ease}`,
        willChange: "width",
      }}
    >
      {/* ── Collapsed Rail Layer (64px) ── */}
      <div
        aria-hidden={!collapsed}
        className="absolute inset-0 flex flex-col items-center py-3 px-2 gap-2.5"
        style={{
          width: 64,
          opacity: collapsed ? 1 : 0,
          transform: collapsed ? "scale(1)" : "scale(0.95)",
          pointerEvents: collapsed ? "auto" : "none",
          transition: collapsed
            ? `opacity 200ms ease 90ms, transform 280ms ${ease} 40ms`
            : `opacity 120ms ease, transform 180ms ${ease}`,
        }}
      >
        <button
          onClick={onReset}
          tabIndex={collapsed ? 0 : -1}
          title="RExplain Home"
          aria-label="RExplain Home"
          className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--snow-row-hover)] transition-colors flex-shrink-0"
        >
          <img src="/logo.svg" alt="RExplain" className="w-6 h-6 rounded-full object-contain drop-shadow-sm" />
        </button>

        <button
          onClick={onToggle}
          tabIndex={collapsed ? 0 : -1}
          className="w-9 h-9 rounded-lg hover:bg-[var(--snow-row-hover)] text-secondary hover:text-primary transition-colors flex items-center justify-center flex-shrink-0"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <span className="material-symbols-outlined text-[18px]">dock_to_left</span>
        </button>

        <div className="w-6 h-[1px] bg-[var(--snow-border)] flex-shrink-0" />

        <div className="flex-1 w-full flex flex-col items-center gap-1.5 overflow-y-auto scroll-hide py-1">
          {repositories.map((repo) => {
            const { name } = repoShortName(repo.repo_url);
            const initials = name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "RP";
            const isCurrent = currentRepoUrl === repo.repo_url;
            return (
              <button
                key={repo.id}
                tabIndex={collapsed ? 0 : -1}
                onClick={() => (isCurrent ? onToggle() : onSelectRepo(repo.repo_url))}
                title={isCurrent ? `${name} (expand threads)` : `Switch to ${name}`}
                aria-label={name}
                className={`relative w-9 h-9 rounded-xl font-mono text-[10px] font-bold tracking-wider flex items-center justify-center transition-all flex-shrink-0 border ${
                  isCurrent
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]"
                    : "bg-[var(--snow-card)] text-secondary border-[var(--snow-border)] hover:bg-[var(--snow-row-hover)] hover:text-primary"
                }`}
              >
                {initials}
              </button>
            );
          })}
        </div>

        <div className="w-6 h-[1px] bg-[var(--snow-border)] flex-shrink-0" />

        <button
          onClick={onNewThread}
          tabIndex={collapsed ? 0 : -1}
          title="New Thread"
          aria-label="New Thread"
          className="w-9 h-9 rounded-xl bg-[var(--snow-card)] hover:bg-[var(--accent)] text-primary hover:text-[var(--accent-fg)] border border-[var(--snow-border)] transition-colors flex items-center justify-center flex-shrink-0"
        >
          <span className="material-symbols-outlined text-[17px]">add</span>
        </button>
      </div>

      {/* ── Expanded Panel Layer (240px Snow Left Sidebar) ── */}
      <div
        aria-hidden={collapsed}
        className="absolute top-0 left-0 bottom-0 flex flex-col"
        style={{
          width: 240,
          opacity: collapsed ? 0 : 1,
          transform: collapsed ? "translateX(-10px)" : "translateX(0)",
          pointerEvents: collapsed ? "none" : "auto",
          transition: collapsed
            ? `opacity 120ms ease, transform 220ms ${ease}`
            : `opacity 220ms ease 70ms, transform 300ms ${ease} 30ms`,
        }}
      >
        {/* Thin repo-switching loading bar */}
        {isRepoSwitching && (
          <div className="w-full h-[2px] bg-transparent relative overflow-hidden flex-shrink-0">
            <div className="absolute top-0 bottom-0 left-0 w-1/3 bg-[var(--accent)] animate-shimmer" />
          </div>
        )}

        {/* Snow Brand Header (matches top bar height) */}
        <div className="h-14 flex items-center justify-between px-4 flex-shrink-0 border-b border-[var(--snow-border)]">
          <button
            onClick={onReset}
            tabIndex={collapsed ? -1 : 0}
            className="flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity"
            title="Back to landing page"
          >
            <img src="/logo.svg" alt="RExplain" className="w-7 h-7 rounded-full object-contain flex-shrink-0 drop-shadow-sm" />
            <span className="font-headline font-semibold text-sm tracking-tight text-primary leading-none">
              RExplain
            </span>
          </button>
          <button
            onClick={onToggle}
            tabIndex={collapsed ? -1 : 0}
            className="w-7 h-7 rounded-lg hover:bg-[var(--snow-row-hover)] text-tertiary hover:text-primary transition-colors flex items-center justify-center"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <span className="material-symbols-outlined text-[17px]">dock_to_left</span>
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 overflow-y-auto scroll-hide px-3 py-3 space-y-4">
          {/* Quick Actions Group */}
          <div>
            <div className="px-2 pb-1.5 text-[11px] font-medium text-tertiary">
              Quick Actions
            </div>
            <button
              onClick={onReset}
              tabIndex={collapsed ? -1 : 0}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-secondary hover:text-primary hover:bg-[var(--snow-row-hover)] transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-[var(--accent)]">add_circle</span>
              <span>New Analysis</span>
            </button>
          </div>

          {/* Repositories & Threads Accordion */}
          <div>
            <div className="px-2 pb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-tertiary">Repositories</span>
              {repositories.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[var(--snow-row-active)] text-[10px] font-mono text-secondary">
                  {repositories.length}
                </span>
              )}
            </div>

            {repositories.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-8 opacity-65">
                <span className="material-symbols-outlined text-2xl mb-1.5 text-tertiary">folder_open</span>
                <p className="font-body text-xs text-secondary">No repositories yet</p>
              </div>
            ) : (
              <div className="space-y-1">
                {repositories.map((repo) => {
                  const { owner, name } = repoShortName(repo.repo_url);
                  const isExpanded = expandedRepo === repo.repo_url;
                  const isCurrent = currentRepoUrl === repo.repo_url;
                  const repoThreads = threads.filter(t => t.repo_url === repo.repo_url);

                  return (
                    <div key={repo.id} className="flex flex-col">
                      {/* Repository Row (Snow active left indicator pill) */}
                      <div
                        className={`relative flex items-center justify-between w-full px-2.5 py-2 rounded-lg transition-colors duration-150 ${
                          isCurrent
                            ? "bg-[var(--snow-row-active)] text-primary font-medium"
                            : "text-secondary hover:bg-[var(--snow-row-hover)] hover:text-primary"
                        }`}
                      >
                        {isCurrent && (
                          <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--accent)]" />
                        )}
                        <button
                          onClick={() => setExpandedRepo(isExpanded ? null : repo.repo_url)}
                          tabIndex={collapsed ? -1 : 0}
                          className="flex-1 flex items-center gap-2 outline-none text-left min-w-0 pl-1"
                          aria-expanded={isExpanded}
                          aria-label={`${name} repository`}
                        >
                          <span
                            className={`material-symbols-outlined text-[15px] flex-shrink-0 ${
                              isCurrent ? "text-[var(--accent)]" : "text-tertiary"
                            }`}
                          >
                            folder_code
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="block text-[13px] tracking-tight truncate">
                              {name}
                            </span>
                            {owner && (
                              <span className="block font-mono text-[10px] text-tertiary truncate">
                                {owner}
                              </span>
                            )}
                          </div>
                          <span
                            className={`material-symbols-outlined text-[15px] transition-transform duration-200 text-tertiary flex-shrink-0 ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          >
                            expand_more
                          </span>
                        </button>

                        {!isCurrent && (
                          <button
                            onClick={() => onSelectRepo(repo.repo_url)}
                            tabIndex={collapsed ? -1 : 0}
                            title={`Analyze ${name}`}
                            aria-label={`Switch to ${name}`}
                            className="ml-1 w-6 h-6 rounded-md bg-[var(--snow-card)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-secondary border border-[var(--snow-border)] flex items-center justify-center transition-colors shrink-0"
                          >
                            <span className="material-symbols-outlined text-[13px]">play_arrow</span>
                          </button>
                        )}
                      </div>

                      {/* Nested Threads */}
                      <div
                        className="grid transition-all duration-250 ease-out"
                        style={{
                          gridTemplateRows: isExpanded ? "1fr" : "0fr",
                          opacity: isExpanded ? 1 : 0,
                        }}
                      >
                        <div className="overflow-hidden">
                          <div className="relative ml-4 mt-1 pl-2.5 py-0.5 space-y-0.5 border-l border-[var(--snow-border)]">
                            {loadingThreads ? (
                              <div className="flex flex-col gap-1.5 py-1.5">
                                {[1, 2].map(i => (
                                  <div key={i} className="h-6 w-28 rounded-md bg-[var(--snow-row-hover)] animate-pulse" />
                                ))}
                              </div>
                            ) : repoThreads.length === 0 ? (
                              <p className="py-1.5 px-2 text-tertiary font-body text-[11px]">
                                No threads yet
                              </p>
                            ) : (
                              repoThreads.map((thread) => {
                                const isActive = currentThreadId === thread.id;
                                return (
                                  <div key={thread.id} className="relative group/thread">
                                    {renamingId === thread.id ? (
                                      <RenameInput
                                        thread={thread}
                                        onSave={onRenameThread}
                                        onCancel={() => setRenamingId(null)}
                                      />
                                    ) : (
                                      <button
                                        onClick={() => onSelectThread(thread)}
                                        tabIndex={collapsed ? -1 : 0}
                                        aria-label={`Thread: ${thread.title}`}
                                        aria-current={isActive ? "true" : undefined}
                                        className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors duration-150 relative flex items-center gap-2 ${
                                          isActive
                                            ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                                            : "text-secondary hover:text-primary hover:bg-[var(--snow-row-hover)]"
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                            isActive
                                              ? "bg-[var(--accent)]"
                                              : "bg-[var(--border-strong)] group-hover/thread:bg-[var(--text-secondary)]"
                                          }`}
                                        />
                                        <span className="text-[12px] truncate pr-9">
                                          {thread.title}
                                        </span>

                                        {/* Hover Actions */}
                                        <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover/thread:opacity-100 transition-opacity bg-[var(--bg-surface)] rounded-md px-0.5 py-0.5 z-20 border border-[var(--snow-border)]">
                                          <span
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setRenamingId(thread.id);
                                            }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label="Rename thread"
                                            onKeyDown={e => { if (e.key === "Enter") { setRenamingId(thread.id); }}}
                                            className="material-symbols-outlined text-[13px] p-1 rounded hover:bg-[var(--snow-row-hover)] hover:text-primary text-secondary transition-colors cursor-pointer"
                                          >edit</span>
                                          {confirmDelete === thread.id ? (
                                            <>
                                              <span
                                                onClick={(e) => { e.stopPropagation(); onDeleteThread(thread.id); setConfirmDelete(null); }}
                                                role="button"
                                                tabIndex={0}
                                                aria-label="Confirm delete"
                                                className="material-symbols-outlined text-[13px] p-1 rounded hover:bg-red-500/20 text-red-500 transition-colors cursor-pointer"
                                              >check_circle</span>
                                              <span
                                                onClick={(e) => { e.stopPropagation(); setConfirmDelete(null); }}
                                                role="button"
                                                tabIndex={0}
                                                aria-label="Cancel delete"
                                                className="material-symbols-outlined text-[13px] p-1 rounded hover:bg-[var(--snow-row-hover)] text-secondary transition-colors cursor-pointer"
                                              >close</span>
                                            </>
                                          ) : (
                                            <span
                                              onClick={(e) => { e.stopPropagation(); setConfirmDelete(thread.id); }}
                                              role="button"
                                              tabIndex={0}
                                              aria-label="Delete thread"
                                              className="material-symbols-outlined text-[13px] p-1 rounded hover:bg-red-500/15 hover:text-red-500 text-secondary transition-colors cursor-pointer"
                                            >delete</span>
                                          )}
                                        </div>
                                      </button>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Bottom New Thread Button */}
        <div className="p-3 flex-shrink-0 mt-auto border-t border-[var(--snow-border)]">
          <button
            onClick={onNewThread}
            tabIndex={collapsed ? -1 : 0}
            aria-label="New Thread"
            className="w-full text-primary hover:text-[var(--accent-fg)] bg-[var(--snow-card)] hover:bg-[var(--accent)] font-headline font-semibold text-xs rounded-xl py-2 flex items-center justify-center gap-1.5 transition-colors duration-150 border border-[var(--snow-border)]"
          >
            <span className="material-symbols-outlined text-[15px]">add</span>
            New Thread
          </button>
        </div>
      </div>
    </aside>
  );
}
