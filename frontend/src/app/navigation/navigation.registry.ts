import { enterpriseNavigation, enterpriseNavigationIcons } from '../modules/enterprise/enterprise.navigation';
import { authenticationNavigation, authenticationNavigationIcons } from '../modules/authentication/authentication.navigation';
import { validateNavigation, type NavigationNode } from './navigation';

/** The composition root registers modules; neither shell nor sidebar knows them. */
export const NAVIGATION: readonly NavigationNode[] = [...enterpriseNavigation, ...authenticationNavigation];
export const NAVIGATION_ICONS = [...enterpriseNavigationIcons, ...authenticationNavigationIcons];
validateNavigation(NAVIGATION);
