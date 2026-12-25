// This file tests the privacy manifest of the iOS app.
//
// TestPrivacyManifestDeclaresEveryRequiredReasonAPI scans the Swift sources of
// the app target and compares the result with ios/chalk/PrivacyInfo.xcprivacy.
// TestPushExtensionUsesNoRequiredReasonAPI makes sure that the push extension
// needs no manifest of its own. The tests only read files.

package tools

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// privacyManifest is the privacy manifest of the app target.
const privacyManifest = "../ios/chalk/PrivacyInfo.xcprivacy"

// appSourceDirs are the directories with the Swift sources of the app target.
var appSourceDirs = []string{"../ios/chalk", "../ios/Shared", "../ios/PushShared"}

// extensionSourceDirs are the directories with the Swift sources of the push
// extension. The extension has no manifest.
var extensionSourceDirs = []string{"../ios/chalkPush", "../ios/PushShared"}

// requiredReasonAPIs lists the five categories of required-reason APIs. Each
// entry has the category key of the manifest and a pattern that matches the
// Swift code that uses an API of that category.
var requiredReasonAPIs = []struct {
	category string
	pattern  *regexp.Regexp
}{
	{"NSPrivacyAccessedAPICategoryUserDefaults", regexp.MustCompile(`\bUserDefaults\b|@AppStorage|NSUserDefaults`)},
	{"NSPrivacyAccessedAPICategorySystemBootTime", regexp.MustCompile(`\bsystemUptime\b|mach_absolute_time|\bCACurrentMediaTime\b`)},
	{"NSPrivacyAccessedAPICategoryFileTimestamp", regexp.MustCompile(`\.(creationDate|modificationDate)\b|contentModificationDateKey|creationDateKey|attributesOfItem|\bgetattrlist\b|\bstat\(`)},
	{"NSPrivacyAccessedAPICategoryDiskSpace", regexp.MustCompile(`volumeAvailableCapacity|systemFreeSize|systemSize\b|\bstatfs\b`)},
	{"NSPrivacyAccessedAPICategoryActiveKeyboards", regexp.MustCompile(`activeInputModes`)},
}

// usedCategories returns the categories that the Swift files under dirs use.
// Each category maps to the first file that uses it. The function stops the
// test if it cannot read a directory.
func usedCategories(t *testing.T, dirs []string) map[string]string {
	t.Helper()
	used := map[string]string{}
	for _, dir := range dirs {
		err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() || !strings.HasSuffix(path, ".swift") {
				return nil
			}
			b, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			for _, api := range requiredReasonAPIs {
				if _, seen := used[api.category]; !seen && api.pattern.Match(b) {
					used[api.category] = path
				}
			}
			return nil
		})
		if err != nil {
			t.Fatalf("walk %s: %v", dir, err)
		}
	}
	return used
}

// TestPrivacyManifestDeclaresEveryRequiredReasonAPI fails in these cases:
//   - The app sources use a category that the manifest does not declare.
//   - The manifest declares a category that no app source uses.
//   - The manifest does not say NSPrivacyTracking false, or it marks a
//     collected data type as used for tracking.
//   - The manifest does not declare the data types EmailAddress, Name, and
//     UserID.
func TestPrivacyManifestDeclaresEveryRequiredReasonAPI(t *testing.T) {
	b, err := os.ReadFile(privacyManifest)
	if err != nil {
		t.Fatalf("read manifest: %v", err)
	}
	manifest := string(b)
	used := usedCategories(t, appSourceDirs)
	if len(used) == 0 {
		t.Fatal("found no required-reason API in the app sources; the scan is broken")
	}
	for category, file := range used {
		if !strings.Contains(manifest, "<string>"+category+"</string>") {
			t.Errorf("%s uses %s, but %s does not declare it", file, category, privacyManifest)
		}
	}
	for _, api := range requiredReasonAPIs {
		if _, ok := used[api.category]; !ok && strings.Contains(manifest, "<string>"+api.category+"</string>") {
			t.Errorf("%s declares %s, but no app source uses it", privacyManifest, api.category)
		}
	}
	if !strings.Contains(manifest, "<key>NSPrivacyTracking</key>\n\t<false/>") {
		t.Error("manifest does not say NSPrivacyTracking false")
	}
	if strings.Contains(manifest, "<key>NSPrivacyCollectedDataTypeTracking</key>\n\t\t\t<true/>") {
		t.Error("manifest marks a collected data type as used for tracking")
	}
	for _, typ := range []string{"EmailAddress", "Name", "UserID", "DeviceID", "EmailsOrTextMessages", "OtherUserContent"} {
		if !strings.Contains(manifest, "<string>NSPrivacyCollectedDataType"+typ+"</string>") {
			t.Errorf("manifest does not declare NSPrivacyCollectedDataType%s", typ)
		}
	}
}

// TestPushExtensionUsesNoRequiredReasonAPI fails if the push extension or the
// code that it shares with the app uses a required-reason API. The extension
// then needs its own PrivacyInfo.xcprivacy.
func TestPushExtensionUsesNoRequiredReasonAPI(t *testing.T) {
	if used := usedCategories(t, extensionSourceDirs); len(used) != 0 {
		t.Errorf("the push extension uses %v; give ios/chalkPush its own PrivacyInfo.xcprivacy", used)
	}
}
