package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
)

const ollamaBaseURL = "http://127.0.0.1:11434"

func discoverOllamaModels(client *http.Client, baseURL string) ([]string, error) {
	response, err := client.Get(baseURL + "/api/tags")
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Ollama returned HTTP %d", response.StatusCode)
	}
	var catalog struct {
		Models []struct {
			Name         string   `json:"name"`
			RemoteHost   string   `json:"remote_host"`
			RemoteModel  string   `json:"remote_model"`
			Capabilities []string `json:"capabilities"`
		} `json:"models"`
	}
	if err := json.NewDecoder(response.Body).Decode(&catalog); err != nil {
		return nil, err
	}
	seen := make(map[string]bool)
	var models []string
	for _, model := range catalog.Models {
		if model.Name == "" || seen[model.Name] || model.RemoteHost != "" || model.RemoteModel != "" || strings.HasSuffix(model.Name, ":cloud") || strings.HasSuffix(model.Name, "-cloud") {
			continue
		}
		canGenerate := len(model.Capabilities) == 0
		for _, capability := range model.Capabilities {
			canGenerate = canGenerate || capability == "completion"
		}
		if canGenerate {
			seen[model.Name] = true
			models = append(models, model.Name)
		}
	}
	sort.Strings(models)
	return models, nil
}
