/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 */

import { useEffect, useRef } from 'react';

/**
 * Applies defaults when the group reset token changes.
 *
 * Undo is a user action that writes to the settings store, so it cannot happen during
 * render: this effect is the minimum needed. The ref keeps it from re-firing on the
 * unrelated re-renders that share the same token, and `applyDefault` is expected to be
 * a stable `useEvent` handler so the effect only reacts to the token itself.
 */
export const useResetToken = (resetToken: number | undefined, applyDefault: () => void) => {
   const appliedToken = useRef(0);

   useEffect(() => {
      if (resetToken && (appliedToken.current !== resetToken)) {
         appliedToken.current = resetToken;
         applyDefault();
      }
   }, [applyDefault, resetToken]);
};
