#!/usr/bin/env bash
# Run as the dedicated frontend publisher, without sudo.
set -euo pipefail

cd /var/www/beitiezhijian/frontend-releases
exec 9>.release.lock
flock -x 9

operation="${1:-}"
release="${2:-}"

is_release_id() {
    [[ "$1" =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]
}

set_link() {
    local link="$1" target="$2"
    ln -sfnT -- "$target" ".$link.next"
    mv -Tf -- ".$link.next" "$link"
}

remove_inactive_release() {
    local target="$1"
    if is_release_id "$target" &&
       [[ "$target" != "$(readlink current)" && "$target" != "$(readlink previous || true)" ]]; then
        rm -rf -- "$target"
    fi
}

case "$operation" in
    prepare)
        is_release_id "$release"
        mkdir -m 0755 -- "$release"
        ;;
    discard)
        is_release_id "$release"
        remove_inactive_release "$release"
        ;;
    publish|verify)
        is_release_id "$release"
        host="${3:-}"
        [[ "$host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
        [[ -d "$release/assets" && -s "$release/index.html" && -s "$release/revision.txt" &&
           -s "$release/.expected-openapi.json" ]]
        [[ "$(cat "$release/revision.txt")" == "${release%%-*}" ]]
        [[ -z "$(find "$release" ! -type f ! -type d -print -quit)" ]]

        active="$(readlink current)"
        [[ -s "$active/index.html" && "$active" != "$release" ]]
        previous="$(readlink previous || true)"
        origin="http://$host"
        curl_options=(--noproxy '*' --fail --silent --show-error --max-time 10 --resolve "$host:80:127.0.0.1")
        if curl --noproxy '*' --silent --head --max-time 5 --resolve "$host:443:127.0.0.1" "https://$host/" >/dev/null; then
            origin="https://$host"
            curl_options=(--noproxy '*' --fail --silent --show-error --max-time 10 --resolve "$host:443:127.0.0.1")
        fi
        curl "${curl_options[@]}" "$origin/api/health" |
            python3 -c 'import json, sys; sys.exit(json.load(sys.stdin).get("database") != "ok")'
        curl "${curl_options[@]}" "$origin/openapi.json" |
            python3 -c 'import json, sys; sys.exit(
                0 if json.load(sys.stdin) == json.load(open(sys.argv[1], encoding="utf-8"))
                else "Live API contract differs. Complete the backend release first."
            )' "$release/.expected-openapi.json"
        if [[ "$operation" == verify ]]; then
            curl "${curl_options[@]}" "$origin/works" | cmp -s -- "$active/index.html" -
            echo 'Upload, live API contract and current frontend verified.'
            exit 0
        fi
        rm -- "$release/.expected-openapi.json"

        set_link current "$release"
        if ! { [[ "$(curl "${curl_options[@]}" "$origin/revision.txt")" == "${release%%-*}" ]] &&
               curl "${curl_options[@]}" "$origin/works" | cmp -s -- "$release/index.html" -; }; then
            set_link current "$active"
            echo 'Frontend smoke test failed. Restored the previous release.' >&2
            exit 1
        fi

        set_link previous "$active"
        remove_inactive_release "$previous"
        ;;
    rollback)
        active="$(readlink current)"
        previous="$(readlink previous)"
        [[ -s "$previous/index.html" && "$previous" != "$active" ]]
        set_link current "$previous"
        set_link previous "$active"
        ;;
    *)
        echo 'Usage: beitie-frontend-release prepare|discard RELEASE, verify|publish RELEASE HOST, or rollback' >&2
        exit 2
        ;;
esac
