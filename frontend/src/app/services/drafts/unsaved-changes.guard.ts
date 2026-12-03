import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { DraftProtectionService } from './draft-protection.service';

export const UnsavedChangesGuard: CanDeactivateFn<unknown> = (_component, _route, current, next) =>
    current.url === next.url || inject(DraftProtectionService).confirmLeave();
