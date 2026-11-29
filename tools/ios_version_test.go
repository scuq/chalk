// Package tools tests the release helper scripts.
//
// TestIOSVersion runs ios-version.sh on copies of the iOS project file.
// It never writes to the project file in the repository.
package tools

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// project is the iOS project file that the tests copy and never change.
const project = "../ios/chalk.xcodeproj/project.xcproj"

// targetName matches the line that starts a target. setting matches a version
// line and captures its key prefix and its kind, MARKETING or CURRENT_PROJECT.
var (
	targetName = regexp.MustCompile(`^      "name": "([^"]*)"`)
	setting    = regexp.MustCompile(`^( *"(MARKETING|CURRENT_PROJECT)_VERSION": )"[^"]*"`)
)

// withVersions returns the project text with the given versions and build number
// in the targets chalk and chalkPush. The app and push arguments are the
// versions of chalk and of chalkPush. The other targets stay unchanged.
func withVersions(text, app, push, build string) string {
	lines := strings.Split(text, "\n")
	target := ""
	for i, l := range lines {
		if m := targetName.FindStringSubmatch(l); m != nil {
			target = m[1]
		}
		m := setting.FindStringSubmatch(l)
		if m == nil || (target != "chalk" && target != "chalkPush") {
			continue
		}
		v := build
		if m[2] == "MARKETING" {
			v = app
			if target == "chalkPush" {
				v = push
			}
		}
		lines[i] = m[1] + `"` + v + `"` + l[len(m[0]):]
	}
	return strings.Join(lines, "\n")
}

// TestIOSVersion checks the version jump, the build number, each refusal with
// an unchanged file, and the defaults of the script.
func TestIOSVersion(t *testing.T) {
	raw, err := os.ReadFile(project)
	if err != nil {
		t.Fatal(err)
	}
	changelog, err := os.ReadFile("../CHANGELOG.md")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`(?m)^## v(\S+)`).FindStringSubmatch(string(changelog))
	if m == nil {
		t.Fatal("no version heading in CHANGELOG.md")
	}
	latest := m[1]

	base := withVersions(string(raw), "0.12.5", "0.12.5", "1")
	if base == withVersions(string(raw), "9.9.9", "9.9.9", "9") {
		t.Fatal("the project file has no version lines in the shipped targets")
	}
	mixed := withVersions(string(raw), "0.12.5", "0.12.4", "1")
	for _, tc := range []struct {
		name, in, arg, want string // an empty want means a nonzero exit and an unchanged file
	}{
		{"jump", base, "0.16.0", withVersions(base, "0.16.0", "0.16.0", "1")},
		{"jump resets the build", withVersions(base, "0.12.5", "0.12.5", "7"), "v0.16.0", withVersions(base, "0.16.0", "0.16.0", "1")},
		{"numeric order", withVersions(base, "0.9.9", "0.9.9", "1"), "0.10.0", withVersions(base, "0.10.0", "0.10.0", "1")},
		{"equal", base, "0.12.5", withVersions(base, "0.12.5", "0.12.5", "2")},
		{"lower", base, "0.12.4", ""},
		{"two numbers", base, "0.16", ""},
		{"prerelease", base, "0.16.0-rc1", ""},
		{"empty", base, "", ""},
		{"targets differ", mixed, "0.16.0", ""},
		{"missing setting", strings.Replace(base, `"MARKETING_VERSION": "0.12.5"`, `"X": "0.12.5"`, 1), "0.16.0", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			file := filepath.Join(t.TempDir(), "project.xcproj")
			if err := os.WriteFile(file, []byte(tc.in), 0o600); err != nil {
				t.Fatal(err)
			}
			out, err := exec.Command("bash", "ios-version.sh", tc.arg, file).CombinedOutput()
			want := tc.want
			if want == "" {
				want = tc.in
				if err == nil {
					t.Errorf("no error, output %s", out)
				}
			} else if err != nil {
				t.Errorf("%v: %s", err, out)
			}
			got, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != want {
				t.Errorf("wrong file content, output %s", out)
			}
		})
	}

	t.Run("defaults", func(t *testing.T) {
		root := t.TempDir()
		file := filepath.Join(root, "ios/chalk.xcodeproj/project.xcproj")
		script, err := os.ReadFile("ios-version.sh")
		if err != nil {
			t.Fatal(err)
		}
		for path, data := range map[string][]byte{
			filepath.Join(root, "tools/ios-version.sh"): script,
			filepath.Join(root, "CHANGELOG.md"):         changelog,
			file:                                        []byte(withVersions(base, "0.0.1", "0.0.1", "3")),
		} {
			if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, data, 0o600); err != nil {
				t.Fatal(err)
			}
		}
		if out, err := exec.Command("bash", filepath.Join(root, "tools/ios-version.sh")).CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, out)
		}
		got, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != withVersions(base, latest, latest, "1") {
			t.Errorf("the file does not carry %s", latest)
		}
	})
}
