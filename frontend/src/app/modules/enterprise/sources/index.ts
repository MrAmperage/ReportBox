import { organizationsSource } from './organizations.source';
import { administratorsSource } from './administrators.source';

export const enterpriseSources = [organizationsSource, administratorsSource] as const;
