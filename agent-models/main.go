package main

import (
	"flag"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"

	tea "charm.land/bubbletea/v2"
)

const anthropicBaseURL = "https://api.anthropic.com"

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "agent-models:", err)
		os.Exit(1)
	}
}

func run() error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	repository := flag.String("repo", "", "repository root (default: found from the working directory)")
	choicesPath := flag.String("file", "", "override the saved choices file")
	isOllama := flag.Bool("ollama", false, "pick installed local Ollama models for Ollama sessions only")
	isListOnly := flag.Bool("list", false, "print agents and models, then exit")
	flag.Parse()

	if *repository == "" {
		workingDirectory, err := os.Getwd()
		if err != nil {
			return err
		}
		if *repository, err = findRepositoryRoot(workingDirectory); err != nil {
			return err
		}
	}
	agents, err := loadAgents(*repository)
	if err != nil {
		return err
	}
	var models []string
	var note string
	fileName := "agent-models.json"
	if *isOllama {
		fileName = "agent-models-ollama.json"
		client := &http.Client{
			Timeout:       3 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		}
		models, err = discoverOllamaModels(client, ollamaBaseURL)
		if err != nil {
			return fmt.Errorf("could not list models from %s; is Ollama running? %w", ollamaBaseURL, err)
		}
		if len(models) == 0 {
			note = "No local generation models found. Install one with ollama pull <model>."
		}
	} else {
		settings, err := loadSettings(filepath.Join(home, ".claude", "settings.json"))
		if err != nil {
			return err
		}
		environment := mergeEnvironment(processEnvironment(), settings.Env)
		var discovered []string
		discovered, note = discoverModels(environment, runAws, nil, anthropicBaseURL)
		models = buildModelList(environment, settings, discovered)
	}
	if *choicesPath == "" {
		*choicesPath = filepath.Join(home, ".claude", fileName)
	}
	choices, err := loadChoices(*choicesPath)
	if err != nil {
		return err
	}

	if *isListOnly {
		for _, agent := range agents {
			effective := agent.DefaultModel
			if saved, isSaved := choices[agent.Type]; isSaved {
				effective = saved
			}
			fmt.Printf("%s\t%s\n", agent.Type, effective)
		}
		fmt.Println()
		for _, model := range models {
			fmt.Println(model)
		}
		if note != "" {
			fmt.Println()
			fmt.Println(note)
		}
		return nil
	}
	_, err = tea.NewProgram(newApp(agents, models, note, *choicesPath, choices)).Run()
	return err
}
