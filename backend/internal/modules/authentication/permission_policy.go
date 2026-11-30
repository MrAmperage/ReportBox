package authentication

const (
	kindSystem        = "system"
	kindAdministrator = "administrator"
	kindCustom        = "custom"
)

// Definition is contributed by modules via Fx group auth_permissions. Explicit
// DefaultAdministrator grants a tenant permission to each built-in administrator.
type Definition struct {
	Code, Name                                  string
	Global, DefaultAdministrator, DefaultSystem bool
}

// grantedByDefault never assigns a permission outside the role's scope.
func (d Definition) grantedByDefault(kind string) bool {
	switch kind {
	case kindSystem:
		return d.Global && d.DefaultSystem
	case kindAdministrator:
		return !d.Global && d.DefaultAdministrator
	default:
		return false
	}
}
