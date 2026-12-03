export const organizationResource = () => '/api/enterprises';
export const tenantResource = (resource: string) => (organizationId: string | null) => organizationId === null ? '' : `/api/enterprises/${encodeURIComponent(organizationId)}/${resource}`;
