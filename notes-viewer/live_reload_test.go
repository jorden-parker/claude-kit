package main

import (
	"bufio"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func writeDevPage(t *testing.T, text string) string {
	t.Helper()
	sourceDirectory := t.TempDir()
	if err := os.WriteFile(filepath.Join(sourceDirectory, "index.html"), []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Setenv("CLAUDE_NOTES_DEV", sourceDirectory)
	return sourceDirectory
}

func TestPageIsTheEmbeddedOneWithoutLiveReloadOutsideDevMode(t *testing.T) {
	t.Setenv("CLAUDE_NOTES_DEV", "")

	page := requestPage("localhost:4000", "/")
	if page.Body.String() != string(indexPage) {
		t.Fatal("page was not the embedded index.html")
	}
	if response := requestPage("localhost:4000", "/api/live-reload"); response.Code != http.StatusNotFound {
		t.Fatalf("live reload status was %d", response.Code)
	}
}

func TestDevModeServesThePageFromDiskWithTheLiveReloadScript(t *testing.T) {
	sourceDirectory := writeDevPage(t, "<html><body>first</body></html>")
	if err := os.WriteFile(filepath.Join(sourceDirectory, "index.html"), []byte("<html><body>edited</body></html>"), 0o644); err != nil {
		t.Fatal(err)
	}

	body := requestPage("localhost:4000", "/").Body.String()
	if !strings.Contains(body, "edited") || !strings.Contains(body, `new EventSource("/api/live-reload")`) {
		t.Fatalf("page was %s", body)
	}
	if strings.Index(body, "EventSource") > strings.Index(body, "</body>") {
		t.Fatalf("live reload script is not inside the body: %s", body)
	}
}

func TestLiveReloadStreamSendsReloadWhenThePageChanges(t *testing.T) {
	sourceDirectory := writeDevPage(t, "<html><body>first</body></html>")
	server := httptest.NewServer(newViewerServer())
	defer server.Close()

	response, err := http.Get(server.URL + "/api/live-reload")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if contentType := response.Header.Get("Content-Type"); contentType != "text/event-stream" {
		t.Fatalf("content type was %q", contentType)
	}

	eventLines := make(chan string)
	go func() {
		scanner := bufio.NewScanner(response.Body)
		for scanner.Scan() {
			if strings.HasPrefix(scanner.Text(), "data:") {
				eventLines <- scanner.Text()
			}
		}
	}()
	readEventLine := func(moment string) string {
		select {
		case line := <-eventLines:
			return line
		case <-time.After(3 * time.Second):
			t.Fatalf("no event %s", moment)
			return ""
		}
	}

	firstLine := readEventLine("when the tab connected")
	servedPage := requestPage("localhost:4000", "/").Body.String()
	if !strings.Contains(servedPage, `"`+strings.TrimPrefix(firstLine, "data: ")+`"`) {
		t.Fatalf("the page does not hold the version %q the stream names, so a tab left open from an older page cannot tell it is stale", firstLine)
	}

	later := time.Now().Add(2 * time.Second)
	if err := os.WriteFile(filepath.Join(sourceDirectory, "index.html"), []byte("<html><body>second</body></html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(filepath.Join(sourceDirectory, "index.html"), later, later); err != nil {
		t.Fatal(err)
	}
	if changedLine := readEventLine("after the page changed"); changedLine == firstLine {
		t.Fatalf("the event after a change still named the old version %q", changedLine)
	}
}
