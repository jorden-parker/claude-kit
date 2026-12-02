package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
)

var builtInTitleTerms = []string{
	"ADHD",
	"AI",
	"API",
	"ASCII",
	"AWS",
	"CD",
	"CI",
	"CLI",
	"CORS",
	"CPU",
	"CRUD",
	"CSRF",
	"CSS",
	"CSV",
	"DB",
	"DNS",
	"E2E",
	"FAQ",
	"GCP",
	"GPU",
	"GUI",
	"HTML",
	"HTTP",
	"HTTPS",
	"ID",
	"IDE",
	"IP",
	"JSON",
	"JSONL",
	"JWT",
	"KPI",
	"LLM",
	"MCP",
	"MLX",
	"MVP",
	"OK",
	"OS",
	"PDF",
	"PID",
	"PNG",
	"PR",
	"QA",
	"RAM",
	"README",
	"RPC",
	"SDK",
	"SQL",
	"SSH",
	"SSL",
	"SSO",
	"SVG",
	"TCP",
	"TDD",
	"TLS",
	"TOML",
	"TTL",
	"TUI",
	"UDP",
	"UI",
	"URI",
	"URL",
	"UTC",
	"UUID",
	"UX",
	"VM",
	"WIP",
	"XML",
	"XSS",
	"YAML",
	"AGENTS.md",
	"CLAUDE.md",
	"ChatGPT",
	"DevOps",
	"GitHub",
	"GitLab",
	"GraphQL",
	"JavaScript",
	"MongoDB",
	"MySQL",
	"Node.js",
	"OAuth",
	"OpenAI",
	"OpenCode",
	"PostgreSQL",
	"README.md",
	"SKILL.md",
	"SQLite",
	"TypeScript",
	"WebSocket",
	"YouTube",
	"gRPC",
	"gh",
	"iOS",
	"iPad",
	"iPhone",
	"macOS",
	"npm",
	"pnpm",
	"Built-In",
	"Dry-Run",
	"End-to-End",
	"Follow-Up",
	"One-Line",
	"Opt-In",
	"Opt-Out",
	"Read-Only",
	"Real-Time",
	"Sign-In",
	"Sign-Up",
}

var titleSmallWords = map[string]bool{
	"a": true, "an": true, "the": true, "and": true, "but": true, "or": true, "nor": true, "for": true, "so": true,
	"yet": true, "as": true, "at": true, "by": true, "in": true, "of": true, "on": true, "to": true, "up": true,
	"via": true, "vs": true,
}

var (
	titleCodeSpanPattern       = regexp.MustCompile("`[^`]*`")
	titlePiecePattern          = regexp.MustCompile(`\s+|\S+`)
	leadingPunctuationPattern  = regexp.MustCompile(`^[("'\[{“‘]*`)
	trailingPunctuationPattern = regexp.MustCompile(`(['’]s)?[)\]}"'”’.,:;!?…]*$`)
	slashCompoundPattern       = regexp.MustCompile(`^\pL+(/\pL+)+$`)
	codeStartPattern           = regexp.MustCompile(`^[/~.$@#-]`)
	codeCharacterPattern       = regexp.MustCompile(`[_\\=(:/]|\.[A-Za-z0-9]`)
)

type titleToken struct {
	Text    string
	IsCode  bool
	IsSpace bool
}

var titleTermsCache struct {
	sync.Mutex
	path     string
	modified time.Time
	size     int64
	terms    map[string]string
}

func resolveTitleTermsFile() string {
	if termsFile := os.Getenv("TITLE_TERMS_FILE"); termsFile != "" {
		return termsFile
	}
	homeFolder, _ := os.UserHomeDir()
	return filepath.Join(homeFolder, ".config", "claude-kit", "title-terms.txt")
}

func parseTitleTerms(text string) []string {
	terms := []string{}
	for _, line := range strings.FieldsFunc(text, func(character rune) bool { return character == '\n' || character == '\r' }) {
		term := strings.TrimSpace(line)
		if term == "" || strings.HasPrefix(term, "#") || strings.ContainsFunc(term, unicode.IsSpace) {
			continue
		}
		terms = append(terms, term)
	}
	return terms
}

func mergeTitleTerms(userTerms []string) map[string]string {
	terms := map[string]string{}
	for _, term := range builtInTitleTerms {
		terms[strings.ToLower(term)] = term
	}
	for _, term := range userTerms {
		terms[strings.ToLower(term)] = term
	}
	return terms
}

func loadTitleTerms() map[string]string {
	termsFile := resolveTitleTermsFile()
	modified, size := time.Time{}, int64(-1)
	if info, err := os.Stat(termsFile); err == nil {
		modified, size = info.ModTime(), info.Size()
	}
	cache := &titleTermsCache
	cache.Lock()
	defer cache.Unlock()
	if cache.terms != nil && cache.path == termsFile && cache.modified.Equal(modified) && cache.size == size {
		return cache.terms
	}
	text, _ := os.ReadFile(termsFile)
	cache.path, cache.modified, cache.size = termsFile, modified, size
	cache.terms = mergeTitleTerms(parseTitleTerms(string(text)))
	return cache.terms
}

func isCodeLikeWord(core string) bool {
	runes := []rune(core)
	return codeStartPattern.MatchString(core) ||
		codeCharacterPattern.MatchString(core) ||
		strings.IndexFunc(string(runes[1:]), unicode.IsUpper) >= 0 ||
		(strings.Contains(core, "-") && core == strings.ToLower(core))
}

func caseTitleCore(core string, terms map[string]string, canLowerSmallWord bool) string {
	lower := strings.ToLower(core)
	if term, isTerm := terms[lower]; isTerm {
		return term
	}
	if slashCompoundPattern.MatchString(core) {
		parts := strings.Split(core, "/")
		for partIndex, part := range parts {
			parts[partIndex] = caseTitleCore(part, terms, false)
		}
		return strings.Join(parts, "/")
	}
	if isCodeLikeWord(core) {
		return core
	}
	if canLowerSmallWord && titleSmallWords[lower] {
		return lower
	}
	runes := []rune(core)
	runes[0] = unicode.ToUpper(runes[0])
	return string(runes)
}

func caseTitleWord(word string, terms map[string]string, canLowerSmallWord bool) string {
	leading := leadingPunctuationPattern.FindString(word)
	unled := word[len(leading):]
	trailing := trailingPunctuationPattern.FindString(unled)
	core := unled[:len(unled)-len(trailing)]
	if core == "" {
		return word
	}
	return leading + caseTitleCore(core, terms, canLowerSmallWord) + trailing
}

func splitTitleTokens(title string) []titleToken {
	tokens := []titleToken{}
	addText := func(text string) {
		for _, piece := range titlePiecePattern.FindAllString(text, -1) {
			tokens = append(tokens, titleToken{Text: piece, IsSpace: strings.TrimSpace(piece) == ""})
		}
	}
	position := 0
	for _, span := range titleCodeSpanPattern.FindAllStringIndex(title, -1) {
		addText(title[position:span[0]])
		tokens = append(tokens, titleToken{Text: title[span[0]:span[1]], IsCode: true})
		position = span[1]
	}
	addText(title[position:])
	return tokens
}

func caseTitle(title string, terms map[string]string) string {
	tokens := splitTitleTokens(title)
	firstWordIndex, lastWordIndex := -1, -1
	for tokenIndex, token := range tokens {
		if token.IsSpace {
			continue
		}
		if firstWordIndex < 0 {
			firstWordIndex = tokenIndex
		}
		lastWordIndex = tokenIndex
	}
	var cased strings.Builder
	isAfterColon := false
	for tokenIndex, token := range tokens {
		if token.IsSpace {
			cased.WriteString(token.Text)
			continue
		}
		isEdgeWord := tokenIndex == firstWordIndex || tokenIndex == lastWordIndex
		canLowerSmallWord := !isEdgeWord && !isAfterColon
		isAfterColon = strings.HasSuffix(token.Text, ":")
		if token.IsCode {
			cased.WriteString(token.Text)
			continue
		}
		cased.WriteString(caseTitleWord(token.Text, terms, canLowerSmallWord))
	}
	return cased.String()
}

func toTitleCase(title string) string {
	return strings.Join(strings.Fields(caseTitle(title, loadTitleTerms())), " ")
}
