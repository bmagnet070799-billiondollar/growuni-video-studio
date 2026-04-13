"use client";

/**
 * useAvatars — React Query hook for the avatars collection.
 *
 * Avatars change rarely (manual admin action only), so a one-time
 * fetch with React Query is appropriate here rather than onSnapshot.
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getAvatars, toggleAvatarActive } from "@/lib/firestore";
import type { Avatar } from "@/types";

const QUERY_KEY = ["avatars"] as const;

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAvatars() {
  return useQuery<Avatar[], Error>({
    queryKey: QUERY_KEY,
    queryFn: getAvatars,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export function useToggleAvatarActive() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      avatarId,
      isActive,
    }: {
      avatarId: string;
      isActive: boolean;
    }) => toggleAvatarActive(avatarId, isActive),

    // Optimistic update — flip the flag immediately, revert on error
    onMutate: async ({ avatarId, isActive }) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      const previous = queryClient.getQueryData<Avatar[]>(QUERY_KEY);

      queryClient.setQueryData<Avatar[]>(QUERY_KEY, (old) =>
        old?.map((a) => (a.id === avatarId ? { ...a, isActive } : a))
      );

      return { previous };
    },

    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(QUERY_KEY, context.previous);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
}
