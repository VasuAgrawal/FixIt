{{- $authors := partial "function/get-authors.html" . -}}
# {{ cond (.Param "capitalize_titles") (title .Title) .Title }}

{{ if .Params.password -}}
  _**{{ T "single.encryptedAbstract" }}**_
{{- else -}}
  {{- /*
    Obsidian links pasted images and files as `static/<file>`, and the site serves
    them from the root (see render-image.html and render-link.html). Left relative,
    they would point into the post's folder, where nothing is, so they become full
    URLs at the site root.
  */ -}}
  {{- $siteRoot := "/" | absURL -}}
  {{ .RawContent | replaceRE "\n?{{% fixit-encryptor .+ %}}((\n|.)*){{% /fixit-encryptor %}}\n?" "" | replaceRE `\]\(static/` (printf "](%s" $siteRoot) }}
{{- end }}

---

> {{ T "single.author"}}: {{ range $i, $author := $authors }}{{ if $i }}, {{ end }}{{ with $author.link }}[{{ $author.name }}]({{ . }}){{ else }}{{ $author.name }}{{ end }}{{ end }}  {{/* EOL */}}
> URL: {{ .Permalink }}  {{/* EOL */}}
{{ $repost := .Param "repost" | default dict -}}
{{ if $repost.enable | and (hasPrefix $repost.url "http") }}> {{ T "single.repost" }} URL: {{ $repost.url }}{{ end }}
