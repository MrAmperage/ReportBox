package organizations

import "testing"

func TestDefault(t *testing.T) {
	d := definition()
	if err := d.Validate(d.Default); err != nil {
		t.Fatal(err)
	}
}
