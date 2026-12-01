import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { apiErrorMessage, type ApiOperation } from './api-error-message';

/** Adapt transport errors to the shared, safe copy. Do not show raw errors. */
export function userErrorMessage(error: unknown, operation: ApiOperation = 'read'): string {
    if (error instanceof HttpErrorResponse) return apiErrorMessage(error.status, operation);
    if (error instanceof TimeoutError) return apiErrorMessage('timeout', operation);
    return apiErrorMessage('unexpected', operation);
}
