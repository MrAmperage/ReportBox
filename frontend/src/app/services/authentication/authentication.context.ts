import { HttpContextToken } from '@angular/common/http';

/** AuthenticationService handles the errors of its own requests. */
export const AUTH_MANAGED_REQUEST = new HttpContextToken<boolean>(() => false);
