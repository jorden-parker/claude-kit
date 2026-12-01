package main

import (
	"bytes"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

const liveReloadScript = `<script>new EventSource("/api/live-reload").onmessage = (event) => { if (event.data !== "%d") location.reload(); };</script>`

const pageCheckInterval = 200 * time.Millisecond

func devSourceDirectory() string {
	return os.Getenv("CLAUDE_NOTES_DEV")
}

func readDevPage(sourceDirectory string) ([]byte, error) {
	page, err := os.ReadFile(filepath.Join(sourceDirectory, "index.html"))
	if err != nil {
		return nil, err
	}
	pageVersion := readPageModifiedTime(sourceDirectory).UnixNano()
	return bytes.Replace(page, []byte("</body>"), []byte(fmt.Sprintf(liveReloadScript, pageVersion)+"</body>"), 1), nil
}

func readPageModifiedTime(sourceDirectory string) time.Time {
	pageStat, err := os.Stat(filepath.Join(sourceDirectory, "index.html"))
	if err != nil {
		return time.Time{}
	}
	return pageStat.ModTime()
}

func streamPageChanges(sourceDirectory string, writer http.ResponseWriter, request *http.Request) {
	writer.Header().Set("Content-Type", "text/event-stream")
	writer.Header().Set("Cache-Control", "no-cache")
	writer.WriteHeader(http.StatusOK)
	http.NewResponseController(writer).Flush()

	sendPageVersion := func(modifiedTime time.Time) {
		fmt.Fprintf(writer, "data: %d\n\n", modifiedTime.UnixNano())
		http.NewResponseController(writer).Flush()
	}
	lastModifiedTime := readPageModifiedTime(sourceDirectory)
	sendPageVersion(lastModifiedTime)
	ticker := time.NewTicker(pageCheckInterval)
	defer ticker.Stop()
	for {
		select {
		case <-request.Context().Done():
			return
		case <-ticker.C:
			modifiedTime := readPageModifiedTime(sourceDirectory)
			if modifiedTime.Equal(lastModifiedTime) {
				continue
			}
			lastModifiedTime = modifiedTime
			sendPageVersion(modifiedTime)
		}
	}
}
