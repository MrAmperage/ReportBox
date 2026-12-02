package accounts

import "testing"

func TestDefaults(t *testing.T) {
	for _, d := range definitions() {
		t.Run(d.Code, func(t *testing.T) {
			if err := d.Validate(d.Default); err != nil {
				t.Fatal(err)
			}
		})
	}
}
func TestSecretAndRequiredFields(t *testing.T) {
	d := accountDefinition(false)
	s := d.Default
	s.Columns[0].Field = "password"
	if d.Validate(s) == nil {
		t.Fatal("password visible in list")
	}
	d = accountDefinition(false)
	s = d.Default
	s.Form = s.Form[:len(s.Form)-1]
	if d.Validate(s) == nil {
		t.Fatal("missing password confirmation")
	}
	d = roleDefinition()
	s = d.Default
	s.Form = s.Form[:2]
	if d.Validate(s) == nil {
		t.Fatal("permission field lost")
	}
}
