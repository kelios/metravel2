// hooks/useCommentsData.ts
// E12: Data + thread logic extracted from CommentsSection.tsx

import { useState, useCallback, useMemo, useRef, useLayoutEffect } from 'react';
import { usePathname, useRouter, type Href } from 'expo-router';
import {
  useTravelComments,
  useTravelCommentTree,
  useCreateComment,
  useUpdateComment,
  useReplyToComment,
} from './useComments';
import { useAuth } from '@/context/AuthContext';
import { sendAnalyticsEvent } from '@/utils/analytics';
import { devWarn } from '@/utils/logger';
import type { TravelComment } from '@/types/comments';
import {
  buildCommentThreadModel,
  buildCommentThreadModelFromTree,
  findTopLevelAncestor as findCommentTopLevelAncestor,
  getCommentParentChain,
} from './comments/commentThreadModel';

type CommentComposerMode =
  | { kind: 'new' }
  | { kind: 'reply'; target: TravelComment }
  | { kind: 'edit'; target: TravelComment };

const NEW_COMMENT: CommentComposerMode = { kind: 'new' };

export function useCommentsData(travelId: number, options?: { enabled?: boolean }) {
  const { isAuthenticated, userId } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isEnabled = options?.enabled ?? true;

  const scope = useMemo(() => ({ travelId, owner: isAuthenticated ? userId : null }), [travelId, isAuthenticated, userId]);
  const activeScope = useRef<typeof scope | null>(null);
  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => { if (activeScope.current === scope) activeScope.current = null; };
  }, [scope]);
  const [composer, setComposer] = useState(() => ({ scope, mode: NEW_COMMENT }));
  const [threadState, setThreadState] = useState(() => ({ scope, ids: new Set<number>() }));
  if (composer.scope !== scope) setComposer({ scope, mode: NEW_COMMENT });
  if (threadState.scope !== scope) setThreadState({ scope, ids: new Set<number>() });
  const mode = composer.scope === scope ? composer.mode : NEW_COMMENT;
  const expandedThreads = threadState.scope === scope ? threadState.ids : new Set<number>();
  const replyTo = mode.kind === 'reply' ? mode.target : null;
  const editComment = mode.kind === 'edit' ? mode.target : null;
  const setExpandedThreads = useCallback((update: Set<number> | ((ids: Set<number>) => Set<number>)) => {
    setThreadState(prev => prev.scope === scope
      ? { scope, ids: typeof update === 'function' ? update(prev.ids) : update }
      : prev);
  }, [scope]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const didWarnAllSubThread = useRef(false);
  const mainThreadId: number | undefined = undefined;

  // Canonical path (BE #711): the backend returns a ready comments tree, so we
  // build the UI model directly from `top_level`/`replies` — no flat-list
  // reconstruction and no BFS sub-thread requests.
  const {
    data: tree,
    isLoading: isLoadingTree,
    error: treeError,
    refetch: refetchTree,
  } = useTravelCommentTree(travelId, { enabled: isEnabled });

  // Flat fallback for older deployments / stale devs where the tree endpoint
  // answers 404 (adapter returns `null`). Only fires once the tree query has
  // settled without a payload, so canonical deployments never issue it.
  const treeUnavailable = !isLoadingTree && !treeError && tree == null;
  const {
    data: flatComments = [],
    isLoading: isLoadingFlat,
    error: flatError,
    refetch: refetchFlat,
  } = useTravelComments(travelId, mainThreadId, {
    enabled: isEnabled && treeUnavailable,
  });

  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  const replyToComment = useReplyToComment();

  const comments = useMemo<TravelComment[]>(
    () => (tree ? tree.flat : flatComments),
    [tree, flatComments],
  );

  // Thread structure
  const { topLevel, replies, allComments, subThreadToParent } = useMemo(() => {
    if (tree) {
      return buildCommentThreadModelFromTree(tree.top_level)
    }
    const model = buildCommentThreadModel(flatComments, didWarnAllSubThread.current)
    if (model.warnedAllSubThread && !didWarnAllSubThread.current && flatComments.length > 0) {
      devWarn('[Comments] All comments ended up as replies; showing them as top-level fallback.')
      didWarnAllSubThread.current = true
    }
    return model
  }, [tree, flatComments]);

  const isLoadingComments = isLoadingTree || (treeUnavailable && isLoadingFlat);
  const commentsError = treeError ?? (treeUnavailable ? flatError : null);
  const refetchComments = useCallback(async () => {
    await refetchTree();
    if (treeUnavailable) {
      await refetchFlat();
    }
  }, [refetchTree, refetchFlat, treeUnavailable]);

  const findTopLevelAncestor = useCallback((commentId: number): number | null => {
    return findCommentTopLevelAncestor(commentId, allComments, subThreadToParent)
  }, [allComments, subThreadToParent]);

  const getParentChain = useCallback((commentId: number): TravelComment[] => {
    return getCommentParentChain(commentId, allComments, subThreadToParent)
  }, [allComments, subThreadToParent]);

  // Handlers
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refetchComments();
    }
    finally { setIsRefreshing(false); }
  }, [refetchComments]);

  const handleSubmitComment = useCallback(async (text: string) => {
    if (activeScope.current !== scope || !isAuthenticated) return;
    if (mode.kind === 'edit') {
      await updateComment.mutateAsync({ commentId: mode.target.id, data: { text } });
    } else if (mode.kind === 'reply') {
      const topLevelId = findTopLevelAncestor(mode.target.id);
      await replyToComment.mutateAsync({
        commentId: mode.target.id,
        data: { text, thread_id: mode.target.thread, travel_id: travelId },
      });
      if (activeScope.current === scope && topLevelId != null) {
        setExpandedThreads(prev => prev.has(topLevelId) ? prev : new Set([...prev, topLevelId]));
      }
    } else {
      await createComment.mutateAsync({ text, travel_id: travelId });
    }
    if (activeScope.current === scope) {
      setComposer(prev => prev.scope === scope && prev.mode === mode ? { scope, mode: NEW_COMMENT } : prev);
    }
  }, [scope, isAuthenticated, travelId, mode, createComment, updateComment, replyToComment, findTopLevelAncestor, setExpandedThreads]);

  const setMode = useCallback((next: CommentComposerMode) => {
    if (activeScope.current === scope) setComposer({ scope, mode: next });
  }, [scope]);
  const handleReply = useCallback((comment: TravelComment) => setMode({ kind: 'reply', target: comment }), [setMode]);
  const handleEdit = useCallback((comment: TravelComment) => setMode({ kind: 'edit', target: comment }), [setMode]);
  const cancelMode = useCallback((kind: 'reply' | 'edit') => {
    setComposer(prev => prev.scope === scope && prev.mode.kind === kind ? { scope, mode: NEW_COMMENT } : prev);
  }, [scope]);
  const handleCancelReply = useCallback(() => cancelMode('reply'), [cancelMode]);
  const handleCancelEdit = useCallback(() => cancelMode('edit'), [cancelMode]);

  const toggleThread = useCallback((commentId: number) => {
    setExpandedThreads((prev) => {
      const s = new Set(prev);
      s.has(commentId) ? s.delete(commentId) : s.add(commentId);
      return s;
    });
  }, [setExpandedThreads]);

  const expandAllThreads = useCallback(() => {
    const ids = topLevel.filter((c) => replies[c.id]?.length > 0).map((c) => c.id);
    setExpandedThreads(new Set(ids));
  }, [topLevel, replies, setExpandedThreads]);

  const collapseAllThreads = useCallback(() => setExpandedThreads(new Set()), [setExpandedThreads]);

  const handleLoginPress = useCallback(() => {
    sendAnalyticsEvent('AuthCtaClicked', { source: 'comments', intent: 'comment', travelId });
    const redirectPath = `${pathname || '/'}#comments`;
    router.push(`/login?intent=comment&redirect=${encodeURIComponent(redirectPath)}` as Href);
  }, [pathname, router, travelId]);

  return {
    isAuthenticated,
    composerKey: JSON.stringify([travelId, scope.owner, mode.kind, mode.kind === 'new' ? null : mode.target.id]),
    comments,
    topLevel,
    replies,
    getParentChain,
    expandedThreads,
    replyTo,
    editComment,
    isLoading: isLoadingComments,
    isRefreshing,
    isSubmitting: createComment.isPending || updateComment.isPending || replyToComment.isPending,
    hasError: !!commentsError,
    threadError: null,
    commentsError,
    mainThread: null,
    handleRefresh,
    handleSubmitComment,
    handleReply: isAuthenticated ? handleReply : undefined,
    handleEdit: isAuthenticated ? handleEdit : undefined,
    handleCancelReply,
    handleCancelEdit,
    toggleThread,
    expandAllThreads,
    collapseAllThreads,
    handleLoginPress,
  };
}
