"""Server-side proxy for the Lichess opening explorer, so the token never reaches the browser."""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

EXPLORER_URL = "https://explorer.lichess.org/lichess"
CACHE_SECONDS = 3600
_cache: dict[str, tuple[float, dict]] = {}


class ExplorerError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def lookup(fen: str, token: str) -> dict:
    if not token:
        raise ExplorerError("The opening explorer needs a LICHESS_TOKEN on the server. See README.", 503)
    cached = _cache.get(fen)
    if cached and time.time() - cached[0] < CACHE_SECONDS:
        return cached[1]
    query = urllib.parse.urlencode({"variant": "standard", "fen": fen, "moves": 10, "topGames": 0, "recentGames": 0})
    request = urllib.request.Request(
        f"{EXPLORER_URL}?{query}",
        headers={"Authorization": f"Bearer {token}", "User-Agent": "chess-academy"},
    )
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 429:
            raise ExplorerError("Lichess rate limit reached. Wait a minute and try again.", 429) from error
        raise ExplorerError(f"Lichess returned HTTP {error.code}.") from error
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise ExplorerError("Could not reach the Lichess explorer.") from error
    result = {key: data.get(key) for key in ("white", "draws", "black", "moves", "opening")}
    if len(_cache) > 2000:
        _cache.clear()
    _cache[fen] = (time.time(), result)
    return result
