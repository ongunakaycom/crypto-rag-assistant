import hashlib
import html
import ipaddress
import math
import os
import re
import secrets
import socket
import uuid
import base64
import logging
from datetime import datetime, timedelta
from email.message import EmailMessage
from urllib.parse import quote

import requests
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv
from pymongo import MongoClient
from werkzeug.security import generate_password_hash, check_password_hash

try:
    from google.oauth2 import id_token as google_id_token
    from google.auth.transport import requests as google_requests
except ImportError:  # pragma: no cover - google-auth is a required dependency
    google_id_token = None
    google_requests = None

logger = logging.getLogger(__name__)


try:
    import dns.resolver
except ImportError:
    dns = None

load_dotenv()


# =========================================================
# CONFIG
# =========================================================
class Config:
    # Accept both naming schemes used across deployments.
    GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY")
    COINGECKO_API_KEY = os.getenv("COINGECKO_API") or os.getenv("COINGECKO_API_KEY")

    # Primary model + automatic fallbacks (tried in order on 404/429/5xx).
    # NOTE: newer Gemini API keys no longer have access to the 1.5/2.5 family,
    # so the defaults target currently-available models.
    MODEL_ID = os.getenv("MODEL_ID", "gemini-3.5-flash-lite")
    MODEL_FALLBACKS = [
        m.strip()
        for m in os.getenv(
            "MODEL_FALLBACKS",
            "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-flash-latest,"
            "gemini-3.6-flash,gemini-3.7-flash",
        ).split(",")
        if m.strip()
    ]

    PORT = int(os.getenv("PORT", "8080"))

    MONGO_URI = os.getenv("MONGO_URI")
    DB_NAME = os.getenv("DB_NAME", "crypto_db")

    # --- CORS: production frontend (Vercel) origin, comma separated ---
    FRONTEND_URL = os.getenv("FRONTEND_URL", "")

    # --- Free tier quota ---
    DAILY_QUESTION_LIMIT = int(os.getenv("DAILY_QUESTION_LIMIT", "3"))
    ADMIN_BYPASS_KEY = os.getenv("ADMIN_BYPASS_KEY")
    GMAIL_SENDER = os.getenv("GMAIL_SENDER", "")
    GMAIL_CLIENT_ID = os.getenv("GMAIL_CLIENT_ID", "")
    GMAIL_CLIENT_SECRET = os.getenv("GMAIL_CLIENT_SECRET", "")
    GMAIL_REFRESH_TOKEN = os.getenv("GMAIL_REFRESH_TOKEN", "")
    GMAIL_FROM_NAME = os.getenv("GMAIL_FROM_NAME", "Crypto RAG Assistant")
    ADMIN_NOTIFY_EMAIL = os.getenv("ADMIN_NOTIFY_EMAIL", "info@ongunakay.com")

    # Google OAuth2 / Google Identity Services client ID.
    # Prefer GOOGLE_CLIENT_ID env var; local dev may fall back to reading the
    # client_secret_*.json file only when the env var is unset.
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")


DISPOSABLE_EMAIL_DOMAINS = {
    "mailinator.com", "tempmail.com", "10minutemail.com", "guerrillamail.com",
    "yopmail.com", "throwawaymail.com", "trashmail.com", "sharklasers.com",
    "getnada.com", "dispostable.com", "maildrop.cc", "tempmail.net",
    "fakeinbox.com", "emailondeck.com", "mohmal.com", "minuteinbox.com",
    "temp-mail.org", "temp-mail.io", "10minutemail.net", "mailnesia.com",
    "mailcatch.com", "mintemail.com", "discard.email", "discardmail.com",
    "33mail.com", "inboxkitten.com", "mailpoof.com", "mailnull.com",
    "mytemp.email", "tempail.com", "tempr.email", "getairmail.com",
    "mailsac.com", "burnermail.io", "emailfake.com", "crazymailing.com",
}


def validate_email_address(email):
    if not isinstance(email, str) or len(email) > 254:
        return "Invalid email address."

    if email.count("@") != 1:
        return "Invalid email address."

    local, domain = email.split("@", 1)
    if not local or any(ch.isspace() or ch in "<>" for ch in local):
        return "Invalid email address."

    domain = domain.rstrip(".").lower()
    labels = domain.split(".")
    if len(labels) < 2:
        return "Invalid email address."

    for label in labels:
        if not (1 <= len(label) <= 63):
            return "Invalid email address."
        if label.startswith("-") or label.endswith("-"):
            return "Invalid email address."
        if not all(ch.isalnum() or ch == "-" for ch in label):
            return "Invalid email address."

    if not labels[-1].isalpha() or len(labels[-1]) < 2:
        return "Invalid email address."
    if any(domain == blocked or domain.endswith("." + blocked) for blocked in DISPOSABLE_EMAIL_DOMAINS):
        return "Disposable or temporary email addresses are not allowed."
    try:
        if dns is not None:
            answers = dns.resolver.resolve(domain, "MX", lifetime=4)
            if not list(answers):
                return "Email domain must have a valid MX record."
        else:
            socket.getaddrinfo(domain, 25, type=socket.SOCK_STREAM)
    except Exception:
        return "Email domain must have a valid MX record."
    return None


def send_email(to_email, subject, text_body, html_body):
    required = (Config.GMAIL_SENDER, Config.GMAIL_CLIENT_ID, Config.GMAIL_CLIENT_SECRET, Config.GMAIL_REFRESH_TOKEN)
    if not all(required):
        raise RuntimeError("GMAIL_SENDER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN must be configured")
    token_response = requests.post(
        "https://oauth2.googleapis.com/token",
        data={"client_id": Config.GMAIL_CLIENT_ID, "client_secret": Config.GMAIL_CLIENT_SECRET,
              "refresh_token": Config.GMAIL_REFRESH_TOKEN, "grant_type": "refresh_token"},
        timeout=15,
    )
    token_response.raise_for_status()
    access_token = token_response.json().get("access_token")
    if not access_token:
        raise RuntimeError("Google OAuth response did not contain an access token")
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{Config.GMAIL_FROM_NAME} <{Config.GMAIL_SENDER}>"
    message["To"] = to_email
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")
    raw_message = base64.urlsafe_b64encode(message.as_bytes()).decode("ascii")
    response = requests.post(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"raw": raw_message}, timeout=20,
    )
    response.raise_for_status()


# =========================================================
# CRYPTO SERVICE (Data + AI) — pure Python, no pandas/ta
# =========================================================
class CryptoService:
    # alias -> CoinGecko id
    COINGECKO_IDS = {
        "bitcoin": "bitcoin",
        "btc": "bitcoin",
        "ethereum": "ethereum",
        "eth": "ethereum",
        "solana": "solana",
        "sol": "solana",
        "avalanche": "avalanche-2",
        "avax": "avalanche-2",
        "xrp": "ripple",
        "ripple": "ripple",
        "cardano": "cardano",
        "ada": "cardano",
        "dogecoin": "dogecoin",
        "doge": "dogecoin",
        "polkadot": "polkadot",
        "dot": "polkadot",
    }

    CACHE_TTL_SECONDS = 300
    RETRY_INTERVAL_SECONDS = 90

    # Keyless fallback sources (CoinGecko's free API rate-limits cloud IPs).
    KRAKEN_PAIRS = {
        "bitcoin": "XBTUSD",
        "ethereum": "ETHUSD",
        "solana": "SOLUSD",
        "avalanche-2": "AVAXUSD",
        "ripple": "XRPUSD",
        "cardano": "ADAUSD",
        "dogecoin": "XDGUSD",
        "polkadot": "DOTUSD",
    }

    COINBASE_PRODUCTS = {
        "bitcoin": "BTC-USD",
        "ethereum": "ETH-USD",
        "solana": "SOL-USD",
        "avalanche-2": "AVAX-USD",
        "ripple": "XRP-USD",
        "cardano": "ADA-USD",
        "dogecoin": "DOGE-USD",
        "polkadot": "DOT-USD",
    }

    SYMBOLS = {
        "bitcoin": "BTC",
        "ethereum": "ETH",
        "solana": "SOL",
        "avalanche-2": "AVAX",
        "ripple": "XRP",
        "cardano": "ADA",
        "dogecoin": "DOGE",
        "polkadot": "DOT",
    }

    def __init__(self):
        # cg_id -> list of [timestamp_ms, price]
        self.coin_data = {}
        self.sources = {}  # cg_id -> provider name
        self.last_fetch = None
        self.last_attempt = None

        self.models = [Config.MODEL_ID] + [
            m for m in Config.MODEL_FALLBACKS if m != Config.MODEL_ID
        ]
        self._working_model = None

        print(f"[AI INIT] Gemini REST key: {'present' if Config.GOOGLE_API_KEY else 'MISSING'}")
        print(f"[AI INIT] Model candidates: {', '.join(self.models)}")
        print(f"[CG INIT] CoinGecko API key: {'present' if Config.COINGECKO_API_KEY else 'MISSING (free tier)'}")

        self._load_all_coin_data()

    # ------------------------------------------------------------------
    # Market data
    # ------------------------------------------------------------------
    def _headers(self):
        headers = {"accept": "application/json"}
        if Config.COINGECKO_API_KEY:
            headers["x-cg-demo-api-key"] = Config.COINGECKO_API_KEY
        return headers

    def _load_from_coingecko(self, cg_id):
        url = f"https://api.coingecko.com/api/v3/coins/{cg_id}/market_chart"
        params = {"vs_currency": "usd", "days": "90", "interval": "daily"}
        resp = requests.get(url, params=params, headers=self._headers(), timeout=15)

        if resp.status_code == 429:
            print(f"[DATA] CoinGecko 429 — rate limit exceeded for {cg_id}.")
            return None
        if resp.status_code in (401, 403):
            print(f"[DATA] CoinGecko {resp.status_code} — access denied for {cg_id}.")
            return None

        resp.raise_for_status()
        prices = resp.json().get("prices", [])
        if not prices:
            print(f"[DATA] CoinGecko returned empty dataset for {cg_id}.")
            return None
        return [[int(p[0]), float(p[1])] for p in prices]

    def _load_from_kraken(self, cg_id):
        pair = self.KRAKEN_PAIRS.get(cg_id)
        if not pair:
            return None
        resp = requests.get(
            "https://api.kraken.com/0/public/OHLC",
            params={"pair": pair, "interval": 1440},
            timeout=15,
        )
        resp.raise_for_status()
        payload = resp.json()
        if payload.get("error"):
            print(f"[DATA] Kraken error for {pair}: {payload['error']}")
            return None
        rows = None
        for key, value in payload.get("result", {}).items():
            if key != "last" and isinstance(value, list) and value:
                rows = value
                break
        if not rows:
            return None
        # [time, open, high, low, close, vwap, volume, count]
        data = [[int(r[0]) * 1000, float(r[4])] for r in rows if len(r) >= 5]
        return data[-90:] if len(data) > 90 else data

    def _load_from_coinbase(self, cg_id):
        product = self.COINBASE_PRODUCTS.get(cg_id)
        if not product:
            return None
        resp = requests.get(
            f"https://api.exchange.coinbase.com/products/{product}/candles",
            params={"granularity": 86400},
            headers={"accept": "application/json"},
            timeout=15,
        )
        resp.raise_for_status()
        rows = resp.json()
        # [[time, low, high, open, close, volume], ...] newest first
        data = [[int(r[0]) * 1000, float(r[4])] for r in rows if len(r) >= 5]
        data.sort(key=lambda x: x[0])
        return data[-90:] if len(data) > 90 else data

    def _load_coin_data(self, cg_id):
        """Try every configured source until one returns usable data."""
        if Config.COINGECKO_API_KEY:
            order = ["coingecko", "kraken", "coinbase"]
        else:
            order = ["kraken", "coinbase", "coingecko"]

        for source in order:
            try:
                if source == "coingecko":
                    data = self._load_from_coingecko(cg_id)
                elif source == "kraken":
                    data = self._load_from_kraken(cg_id)
                else:
                    data = self._load_from_coinbase(cg_id)
            except Exception as e:
                print(f"[DATA] {source} failed for {cg_id}: {e}")
                data = None

            if data and len(data) >= 14:
                print(
                    f"[DATA] {cg_id}: {len(data)} points from {source}, "
                    f"latest price ${data[-1][1]:,.2f}"
                )
                return data, source

        print(f"[DATA ERROR] All market data sources failed for {cg_id}.")
        return None, None

    def _load_all_coin_data(self):
        loaded = {}
        sources = {}
        # One request per unique CoinGecko id (aliases share the same dataset).
        for cg_id in dict.fromkeys(self.COINGECKO_IDS.values()):
            data, source = self._load_coin_data(cg_id)
            if data is not None:
                loaded[cg_id] = data
                sources[cg_id] = source
        if loaded:
            self.coin_data = loaded
            self.sources = sources
        self.last_attempt = datetime.utcnow()
        if loaded:
            self.last_fetch = datetime.utcnow()
        print(f"[DATA] Loaded {len(self.coin_data)} coin datasets.")

    def _refresh_if_stale(self):
        now = datetime.utcnow()
        if self.last_fetch is None:
            # Nothing loaded yet: retry, but throttle repeated failures.
            if (
                self.last_attempt is None
                or (now - self.last_attempt).total_seconds() > self.RETRY_INTERVAL_SECONDS
            ):
                self._load_all_coin_data()
            return
        if (now - self.last_fetch).total_seconds() > self.CACHE_TTL_SECONDS:
            print("[DATA] Cache is stale — refreshing...")
            self._load_all_coin_data()

    # ------------------------------------------------------------------
    # Pure-Python technical indicators
    # ------------------------------------------------------------------
    @staticmethod
    def _compute_rsi(prices, window=14):
        """Wilder's RSI over a list of prices (newest last)."""
        if len(prices) < window + 1:
            return None
        deltas = [prices[i] - prices[i - 1] for i in range(1, len(prices))]
        gains = [max(d, 0.0) for d in deltas]
        losses = [max(-d, 0.0) for d in deltas]

        avg_gain = sum(gains[:window]) / window
        avg_loss = sum(losses[:window]) / window

        for i in range(window, len(deltas)):
            avg_gain = (avg_gain * (window - 1) + gains[i]) / window
            avg_loss = (avg_loss * (window - 1) + losses[i]) / window

        if avg_loss == 0:
            return 100.0
        rs = avg_gain / avg_loss
        return 100.0 - (100.0 / (1.0 + rs))

    @staticmethod
    def _compute_std(values):
        if len(values) < 2:
            return 0.0
        mean = sum(values) / len(values)
        var = sum((v - mean) ** 2 for v in values) / len(values)
        return math.sqrt(var)

    # ------------------------------------------------------------------
    # Coin detection + metrics
    # ------------------------------------------------------------------
    @classmethod
    def detect_coin_ids(cls, text):
        """Return a sorted list of CoinGecko ids detected in the text."""
        if not text:
            return ["bitcoin"]
        found = []
        text_lower = text.lower()
        for alias, cg_id in cls.COINGECKO_IDS.items():
            if re.search(r"\b" + re.escape(alias) + r"\b", text_lower):
                if cg_id not in found:
                    found.append(cg_id)
        return found or ["bitcoin"]

    def get_coin_metrics(self, coin_id):
        """Return a metrics dict for a CoinGecko id or alias."""
        self._refresh_if_stale()

        cg_id = self.COINGECKO_IDS.get(coin_id.lower(), coin_id.lower())
        data = self.coin_data.get(cg_id)
        if not data or len(data) < 14:
            return None

        closes = [p[1] for p in data]
        current_price = closes[-1]

        rsi = self._compute_rsi(closes, window=14)

        change_pct = (
            ((current_price - closes[-2]) / closes[-2]) * 100 if len(closes) >= 2 else 0.0
        )

        trend = "BULLISH" if change_pct > 0.5 else "BEARISH" if change_pct < -0.5 else "SIDEWAYS"

        if rsi is None:
            signal = "HOLD"
        elif rsi < 30:
            signal = "STRONG BUY"
        elif rsi > 70:
            signal = "STRONG SELL"
        else:
            signal = "HOLD"

        recent_closes = closes[-30:] if len(closes) >= 30 else closes
        returns = [
            (recent_closes[i] - recent_closes[i - 1]) / recent_closes[i - 1]
            for i in range(1, len(recent_closes))
            if recent_closes[i - 1]
        ]
        volatility = self._compute_std(returns) * 100 if returns else 0.0

        recent = closes[-50:] if len(closes) >= 50 else closes
        last_ts_ms = data[-1][0]
        last_updated = datetime.utcfromtimestamp(last_ts_ms / 1000).strftime("%Y-%m-%d")

        provider_key = self.sources.get(cg_id, "market data")
        provider_name = {
            "coingecko": "CoinGecko",
            "kraken": "Kraken",
            "coinbase": "Coinbase",
        }.get(provider_key, provider_key.title())

        return {
            "coin": cg_id,
            "symbol": self.SYMBOLS.get(cg_id, cg_id.upper()),
            "price": round(float(current_price), 2),
            "rsi": round(float(rsi), 2) if rsi is not None else None,
            "trend": trend,
            "signal": signal,
            "change_24h": f"{change_pct:.2f}%",
            "volatility": round(float(volatility), 2),
            "support": round(float(min(recent)), 2),
            "resistance": round(float(max(recent)), 2),
            "last_updated": last_updated,
            "source": f"{provider_name} (live)",
        }

    def get_all_metrics_for_message(self, user_message):
        """Detect every coin mentioned and return metrics for each."""
        results = []
        for cg_id in self.detect_coin_ids(user_message):
            m = self.get_coin_metrics(cg_id)
            if m:
                results.append(m)
        return results

    # ------------------------------------------------------------------
    # Gemini (direct REST — no heavy SDK)
    # ------------------------------------------------------------------
    def _call_gemini(self, prompt):
        if not Config.GOOGLE_API_KEY:
            return None

        candidates = [self._working_model] if self._working_model else list(self.models)
        last_error = None

        for model in candidates:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                resp = requests.post(
                    url,
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": Config.GOOGLE_API_KEY,
                    },
                    json={
                        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "temperature": 0.7,
                            "maxOutputTokens": 800,
                        },
                    },
                    timeout=45,
                )

                if resp.status_code == 404:
                    last_error = f"{model}: model not found (404)"
                    continue

                if resp.status_code == 429:
                    last_error = f"{model}: rate limited (429)"
                    continue

                resp.raise_for_status()
                payload = resp.json()
                text = "".join(
                    part.get("text", "")
                    for cand in payload.get("candidates", [])
                    for part in cand.get("content", {}).get("parts", [])
                ).strip()

                if text:
                    self._working_model = model
                    return text

                last_error = f"{model}: empty response"
            except Exception as e:
                last_error = f"{model}: {e}"
                continue

        print(f"[AI ERROR] Gemini call failed: {last_error}")
        return None

    def chat(self, user_message, conversation_history=None):
        metrics_list = self.get_all_metrics_for_message(user_message)

        if metrics_list:
            market_data_lines = []
            for m in metrics_list:
                market_data_lines.append(
                    f"\n{m['symbol']} ({m['source']}):\n"
                    f"- Price: ${m['price']:,.2f}\n"
                    f"- RSI (14): {m['rsi']}\n"
                    f"- Trend: {m['trend']}\n"
                    f"- Signal: {m['signal']}\n"
                    f"- 24h Change: {m['change_24h']}\n"
                    f"- Volatility: {m['volatility']}%\n"
                    f"- Support: ${m['support']:,.2f}\n"
                    f"- Resistance: ${m['resistance']:,.2f}\n"
                    f"- Last update: {m['last_updated']}"
                )
            market_data_block = "".join(market_data_lines)
            data_header = (
                f"Current cryptocurrency market data "
                f"({', '.join(m['symbol'] for m in metrics_list)} — live market data):"
            )
        else:
            market_data_block = (
                "\nLive market data is temporarily unavailable. Answer from general knowledge "
                "and clearly say that live data could not be fetched right now."
            )
            data_header = "Market data status:"

        system_prompt = f"""You are an experienced crypto market analyst and chat assistant named "Crypto Bot".
Talk to users in a friendly, natural, helpful way — behave like ChatGPT or Gemini.

{data_header}{market_data_block}

Rules:
1. If the user greets you, greet back and ask how they are.
2. If asked about any cryptocurrency (Bitcoin, Ethereum, Solana, Avalanche, XRP, etc.), use the live data above for that specific coin.
3. You can chat about general crypto topics (blockchain, altcoins, market trends, etc.).
4. NEVER reply with a template like "📊 Market Update". Speak naturally.
5. Keep answers concise but detailed when needed.
6. Reply in the same language the user writes in (default: English).
7. Mention that this is not financial advice when relevant, but don't repeat it every message.
8. Ask follow-up questions to keep the conversation going.
9. If the user asks about predictions ("tomorrow", "next week"), reason from the data but avoid certainty.
"""

        history_text = ""
        if conversation_history:
            for msg in conversation_history[-10:]:
                role = "User" if msg.get("role") == "user" else "Bot"
                history_text += f"{role}: {msg.get('content', '')}\n"

        full_prompt = (
            f"{system_prompt}\n\n"
            f"--- Conversation history ---\n{history_text}\n"
            f"--- New message ---\nUser: {user_message}\nBot:"
        )

        reply = self._call_gemini(full_prompt)
        if reply:
            return reply

        if not Config.GOOGLE_API_KEY:
            return "The AI service is not configured yet (missing GOOGLE_API_KEY)."
        return "Something went wrong while contacting the AI provider. Please try again."


# =========================================================
# AUTH SERVICE (MongoDB)
# =========================================================
class AuthService:
    def __init__(self):
        if not Config.MONGO_URI:
            print("[MONGO INIT] No MONGO_URI provided, auth disabled.")
            self.users = None
            self.sessions = None
            self.chat_sessions = None
            self.signup_attempts = None
            self.signup_attempts_memory = {}
            return

        try:
            client = MongoClient(Config.MONGO_URI, serverSelectionTimeoutMS=8000)
            db = client[Config.DB_NAME]
            self.users = db["users"]
            self.sessions = db["sessions"]                # auth tokens
            self.chat_sessions = db["chat_sessions"]      # chat history
            self.signup_attempts = db["signup_attempts"]
            self.signup_attempts_memory = {}
            self.signup_attempts.create_index("created_at", expireAfterSeconds=3600)

            # Indexes
            self.users.create_index("email", unique=True)
            self.sessions.create_index("token", unique=True)
            self.sessions.create_index("user_id")
            self.chat_sessions.create_index("session_id", unique=True)

            client.admin.command("ping")
            print(f"[MONGO INIT] Connected to '{Config.DB_NAME}' | users, sessions, chat_sessions ready.")
        except Exception as e:
            self.users = None
            self.sessions = None
            self.chat_sessions = None
            self.signup_attempts = None
            self.signup_attempts_memory = {}
            print(f"[MONGO ERROR] {e}")

    # ------------------------------------------------------------------
    def _public_user(self, user):
        created = user.get("created_at")
        return {
            "id": user["_id"],
            "email": user["email"],
            "name": user.get("name", ""),
            "photoURL": user.get("photoURL"),
            "created_at": created.isoformat() if hasattr(created, "isoformat") else created,
        }

    # ------------------------------------------------------------------
    def signup(self, email, password, name=None):
        if self.users is None:
            return {"success": False, "error": "Veritabanı bağlantısı yok"}, 503

        email = email.strip().lower()
        if self.users.find_one({"email": email}):
            return {"success": False, "error": "Bu email zaten kayıtlı"}, 409

        now = datetime.utcnow()
        raw_token = secrets.token_urlsafe(32)
        user_id = str(uuid.uuid4())
        doc = {
            "_id": user_id,
            "email": email,
            "name": (name or email.split("@")[0]).strip(),
            "photoURL": None,
            "password_hash": generate_password_hash(password),
            "created_at": now,
            "is_verified": False,
            "verification_token_hash": hashlib.sha256(raw_token.encode()).hexdigest(),
            "verification_expires_at": now + timedelta(hours=24),
            "verification_last_sent_at": now,
        }
        self.users.insert_one(doc)
        try:
            send_verification_email(email, raw_token)
        except Exception as exc:
            print(f"[GMAIL API ERROR] Verification email delivery failed: {exc}")
            self.users.delete_one({"_id": user_id, "is_verified": False})
            return {"success": False, "error": "Verification email could not be sent. Please try again later."}, 502

        return {
            "success": True,
            "message": "Verification link sent. Please check your inbox.",
            "email": email,
        }, 201

    # ------------------------------------------------------------------
    def login(self, email, password):
        if self.users is None:
            return {"success": False, "error": "Veritabanı bağlantısı yok"}, 503

        email = email.strip().lower()
        user = self.users.find_one({"email": email})
        # OAuth-only users (Google sign-in) have no usable password hash and
        # must sign in via /auth/google, not /auth/login.
        if not user or not user.get("password_hash") or not check_password_hash(user["password_hash"], password):
            return {"success": False, "error": "Email veya şifre yanlış"}, 401
        if user.get("is_verified") is not True:
            return {"success": False, "error": "EMAIL_NOT_VERIFIED", "message": "Please verify your email address before logging in."}, 403

        token = str(uuid.uuid4())
        self.sessions.insert_one({
            "token": token,
            "user_id": user["_id"],
            "created_at": datetime.utcnow(),
        })

        return {
            "success": True,
            "token": token,
            "user": self._public_user(user),
        }, 200

    # ------------------------------------------------------------------
    def verify_token(self, token):
        if self.sessions is None or not token:
            return None
        sess = self.sessions.find_one({"token": token})
        if not sess:
            return None
        return self.users.find_one({"_id": sess["user_id"]})

    def get_token_user(self, token):
        if self.sessions is None or not token:
            return None
        sess = self.sessions.find_one({"token": token})
        return self.users.find_one({"_id": sess["user_id"]}) if sess else None

    def verify_email(self, raw_token, ip="unknown"):
        if self.users is None or not raw_token:
            return {"success": False, "error": "Invalid or expired verification link."}, 400
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        user = self.users.find_one_and_update(
            {"verification_token_hash": token_hash, "verification_expires_at": {"$gt": datetime.utcnow()}, "is_verified": False},
            {"$set": {"is_verified": True}, "$unset": {"verification_token_hash": "", "verification_expires_at": "", "verification_last_sent_at": ""}},
            return_document=True,
        )
        if not user:
            return {"success": False, "error": "Invalid or expired verification link."}, 400
        created = user.get("created_at")
        created_text = created.isoformat() + "Z" if created else "unknown"
        try:
            parsed_ip = ipaddress.ip_address(ip)
            ip = str(ipaddress.ip_network(f"{ip}/{24 if parsed_ip.version == 4 else 64}", strict=False))
        except ValueError:
            pass
        safe_email = html.escape(user["email"])
        try:
            send_email(Config.ADMIN_NOTIFY_EMAIL, "Crypto RAG Assistant: new verified user",
                f"A new user verified their account.\nEmail: {user['email']}\nRegistered (UTC): {created_text}\nIP: {ip}\nVerified: yes",
                f"<h2>New verified user</h2><p>Email: {safe_email}</p><p>Registered (UTC): {html.escape(created_text)}</p><p>IP: {html.escape(ip)}</p><p>Verified: yes</p>")
        except Exception as exc:
            print(f"[GMAIL API ERROR] Admin notification failed: {exc}")
        return {"success": True, "message": "IDENTITY VERIFIED // ACCESS GRANTED"}, 200

    def resend_verification(self, email):
        if self.users is None:
            return {"success": False, "error": "Database unavailable."}, 503
        user = self.users.find_one({"email": email.strip().lower()})
        if not user or user.get("is_verified") is True:
            return {"success": True, "message": "If the account needs verification, a link has been sent."}, 200
        last_sent = user.get("verification_last_sent_at")
        if last_sent and (datetime.utcnow() - last_sent).total_seconds() < 60:
            return {"success": False, "error": "Please wait before requesting another verification email."}, 429
        raw_token = secrets.token_urlsafe(32)
        now = datetime.utcnow()
        self.users.update_one({"_id": user["_id"]}, {"$set": {"verification_token_hash": hashlib.sha256(raw_token.encode()).hexdigest(), "verification_expires_at": now + timedelta(hours=24), "verification_last_sent_at": now}})
        try:
            send_verification_email(user["email"], raw_token)
        except Exception as exc:
            print(f"[GMAIL API ERROR] Resend failed: {exc}")
            return {"success": False, "error": "Verification email could not be sent. Please try again later."}, 502
        return {"success": True, "message": "Verification link sent."}, 200

    # ------------------------------------------------------------------
    def logout(self, token):
        if self.sessions is not None and token:
            self.sessions.delete_one({"token": token})
        return {"success": True}, 200

    # ------------------------------------------------------------------
    def update_profile(self, user_id, name=None, photo_url=None):
        if self.users is None:
            return {"success": False, "error": "Veritabanı bağlantısı yok"}, 503

        update = {}
        if name is not None:
            stripped = name.strip()
            if stripped:
                update["name"] = stripped
        if photo_url is not None:
            update["photoURL"] = photo_url

        if not update:
            return {"success": False, "error": "Güncellenecek alan yok"}, 400

        update["updated_at"] = datetime.utcnow()
        self.users.update_one({"_id": user_id}, {"$set": update})

        user = self.users.find_one({"_id": user_id})
        if not user:
            return {"success": False, "error": "Kullanıcı bulunamadı"}, 404

        return {"success": True, "user": self._public_user(user)}, 200

    # ------------------------------------------------------------------
    # Chat history (MongoDB)
    # ------------------------------------------------------------------
    def get_chat_history(self, session_id, limit=40):
        if self.chat_sessions is None:
            return []
        doc = self.chat_sessions.find_one({"session_id": session_id})
        if not doc:
            return []
        return doc.get("history", [])[-limit:]

    def save_chat_history(self, session_id, history, limit=40):
        if self.chat_sessions is None:
            return
        trimmed = history[-limit:]
        self.chat_sessions.update_one(
            {"session_id": session_id},
            {
                "$set": {
                    "history": trimmed,
                    "updated_at": datetime.utcnow(),
                },
                "$setOnInsert": {"created_at": datetime.utcnow()},
            },
            upsert=True,
        )

    def clear_chat_history(self, session_id):
        if self.chat_sessions is None:
            return
        self.chat_sessions.update_one(
            {"session_id": session_id},
            {"$set": {"history": [], "updated_at": datetime.utcnow()}},
            upsert=True,
        )


# =========================================================
# QUOTA SERVICE (Free tier: N questions / day, UTC reset)
# =========================================================
class QuotaService:
    """
    Daily question quota, enforced server-side before any AI provider call.

    Client identity: authenticated user id when a valid Bearer token is
    present, otherwise the frontend session_id + client IP fingerprint.
    Counters are persisted in MongoDB when available, with an in-memory
    fallback (counters reset if the process restarts without a DB).
    """

    def __init__(self):
        self.limit = Config.DAILY_QUESTION_LIMIT
        self._memory = {}  # client_key -> {"date": "YYYY-MM-DD", "count": int}
        self.collection = None
        if auth_service.users is not None:
            try:
                db = auth_service.users.database
                self.collection = db["quotas"]
                self.collection.create_index("client_key", unique=True)
                print("[QUOTA INIT] MongoDB-backed quota counters ready.")
            except Exception as e:
                self.collection = None
                print(f"[QUOTA INIT] Mongo quota unavailable, using memory: {e}")
        else:
            print("[QUOTA INIT] No DB — in-memory quota counters (reset on restart).")

    # ------------------------------------------------------------------
    @staticmethod
    def _utc_today():
        return datetime.utcnow().strftime("%Y-%m-%d")

    @staticmethod
    def _next_utc_midnight():
        now = datetime.utcnow()
        tomorrow = datetime(now.year, now.month, now.day) + timedelta(days=1)
        return tomorrow.isoformat() + "Z"

    def _client_key(self, data):
        token = get_bearer_token()
        user = auth_service.verify_token(token) if token else None
        if user:
            return f"user:{user['_id']}"
        session_id = (data.get("session_id") or "").strip() if data else ""
        ip = (
            request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            or request.remote_addr
            or "unknown"
        )
        ua = (request.headers.get("User-Agent") or "")[:80]
        fingerprint = f"{session_id}|{ip}|{ua}"
        return "anon:" + hashlib.sha256(fingerprint.encode()).hexdigest()[:24]

    def _is_admin(self):
        key = Config.ADMIN_BYPASS_KEY
        return bool(key) and request.headers.get("X-Admin-Key", "") == key

    # ------------------------------------------------------------------
    def get_usage(self, client_key):
        """Return (used, date) for the client, for today (UTC)."""
        today = self._utc_today()
        if self.collection is not None:
            doc = self.collection.find_one({"client_key": client_key})
            if doc and doc.get("date") == today:
                return int(doc.get("count", 0)), today
            return 0, today
        entry = self._memory.get(client_key)
        if entry and entry["date"] == today:
            return entry["count"], today
        return 0, today

    def check(self, data):
        """Returns (allowed, payload) where payload has remaining/limit/reset_at."""
        client_key = self._client_key(data)
        used, _ = self.get_usage(client_key)
        remaining = max(0, self.limit - used)
        payload = {
            "remaining": remaining,
            "used": used,
            "limit": self.limit,
            "reset_at": self._next_utc_midnight(),
        }
        if used >= self.limit:
            payload["error"] = "Daily question limit reached. Your quota resets at 00:00 UTC."
            return False, payload
        return True, payload

    def consume(self, data):
        """Atomically consume one question. Returns the updated payload."""
        from pymongo import ReturnDocument

        client_key = self._client_key(data)
        today = self._utc_today()

        if self.collection is not None:
            # Reset stale counters from previous days, then increment today's.
            self.collection.update_one(
                {"client_key": client_key, "date": {"$ne": today}},
                {"$set": {"date": today, "count": 0}},
            )
            doc = self.collection.find_one_and_update(
                {"client_key": client_key},
                {
                    "$inc": {"count": 1},
                    "$setOnInsert": {"date": today, "created_at": datetime.utcnow()},
                },
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
            used = int(doc.get("count", 0))
        else:
            entry = self._memory.get(client_key)
            if not entry or entry["date"] != today:
                self._memory[client_key] = {"date": today, "count": 1}
            else:
                entry["count"] += 1
            used = self._memory[client_key]["count"]

        return {
            "remaining": max(0, self.limit - used),
            "used": used,
            "limit": self.limit,
            "reset_at": self._next_utc_midnight(),
        }


# =========================================================
# FLASK APP
# =========================================================
app = Flask(__name__)


# ---------------------------------------------------------
# CORS: localhost (dev) + Vercel production origin(s) +
# any *.vercel.app preview deployment.
# ---------------------------------------------------------
def _build_cors_regex():
    patterns = [r"https?://(localhost|127\.0\.0\.1)(:\d+)?"]
    patterns.append(r"https://[a-z0-9\-]+\.vercel\.app")
    for origin in [o.strip() for o in Config.FRONTEND_URL.split(",") if o.strip()]:
        escaped = re.escape(origin.rstrip("/"))
        patterns.append(escaped)
    return "|".join(patterns)


CORS(
    app,
    resources={r"/*": {"origins": _build_cors_regex()}},
    methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
)

crypto_service = CryptoService()
auth_service = AuthService()
quota_service = QuotaService()


# =========================================================
# HELPERS
# =========================================================
def get_bearer_token():
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header.replace("Bearer ", "").strip()
    return None


def get_client_ip():
    # Reverse proxies append the address they observed; use the right-most hop
    # rather than trusting a client-supplied left-most X-Forwarded-For value.
    forwarded = request.headers.get("X-Forwarded-For", "")
    forwarded_hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    return (forwarded_hops[-1] if forwarded_hops else None) or request.remote_addr or "unknown"


def send_verification_email(email, raw_token):
    frontend = Config.FRONTEND_URL.rstrip("/")
    link = f"{frontend}/verify-email?token={quote(raw_token)}"
    safe_link = html.escape(link, quote=True)
    safe_email = html.escape(email)
    text_body = f"Verify your Crypto RAG Assistant account: {link}\nThis link expires in 24 hours."
    html_body = f"<h2>Verify your email address</h2><p>Hello {safe_email},</p><p><a href=\"{safe_link}\">Verify your account</a></p><p>This link expires in 24 hours.</p>"
    send_email(email, "Verify your Crypto RAG Assistant account", text_body, html_body)


# =========================================================
# HEALTH
# =========================================================
@app.route("/", methods=["GET"])
def health_check():
    return jsonify({
        "status": "online",
        "message": "Crypto Chat Bot API is running",
        "model": crypto_service._working_model or Config.MODEL_ID,
        "coingecko_key": bool(Config.COINGECKO_API_KEY),
        "google_key": bool(Config.GOOGLE_API_KEY),
        "mongo_connected": auth_service.users is not None,
        "db_name": Config.DB_NAME,
        "data_loaded": len(crypto_service.coin_data) > 0,
        "coins_loaded": list(crypto_service.coin_data.keys()),
        "data_sources": crypto_service.sources,
        "rows": sum(len(d) for d in crypto_service.coin_data.values()),
        "last_fetch": crypto_service.last_fetch.isoformat() if crypto_service.last_fetch else None,
    }), 200


@app.route("/health", methods=["GET"])
def health():
    return health_check()


# =========================================================
# GOOGLE IDENTITY SERVICES (OAuth2 ID token verification)
# =========================================================
def _get_google_client_id():
    """Resolve the Google OAuth client ID.

    Production: GOOGLE_CLIENT_ID env var (set on Render).
    Local dev fallback: read backend/client_secret_*.json only when the env var
    is unset. The secret file is gitignored and never read for its secret.
    """
    cid = Config.GOOGLE_CLIENT_ID
    if cid:
        return cid
    try:
        import glob as _glob
        import json as _json
        for pattern in ("client_secret_*.json", "backend/client_secret_*.json"):
            for path in _glob.glob(pattern):
                with open(path, "r", encoding="utf-8") as f:
                    data = _json.load(f)
                web = data.get("web", {})
                if web.get("client_id"):
                    return web["client_id"]
                if data.get("client_id"):
                    return data["client_id"]
    except Exception:
        pass
    return None


def verify_google_id_token(credential):
    """Verify a Google Identity Services ID token.

    Returns (profile_dict, None) on success or (None, error_message) on failure.
    Checks signature, expiry, audience, issuer and email_verified.
    """
    if google_id_token is None or google_requests is None:
        return None, "Google OAuth library is not available on the server."
    client_id = _get_google_client_id()
    if not client_id:
        logger.warning("auth.google: not_configured")
        return None, "Google OAuth is not configured on the server."
    if not credential or not isinstance(credential, str):
        logger.warning("auth.google: missing_credential")
        return None, "Google kimlik jetarı eksik."
    try:
        req = google_requests.Request()
        info = google_id_token.verify_oauth2_token(credential, req, audience=client_id)
    except Exception as exc:
        reason = str(exc or "").lower()
        if "expired" in reason:
            logger.warning("auth.google: token_expired")
        elif "audience" in reason or "wrong audience" in reason:
            logger.warning("auth.google: audience_mismatch")
        elif "issuer" in reason:
            logger.warning("auth.google: issuer_mismatch")
        else:
            logger.warning("auth.google: invalid_token (%s)", type(exc).__name__)
        return None, "Invalid Google ID token."
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        return None, "Invalid token issuer."
    # Per Google Identity Services, the ID token's audience must match our
    # OAuth client ID. (verify_oauth2_token also enforces this when audience is
    # passed; this is an explicit defense-in-depth check.)
    aud = info.get("aud")
    if isinstance(aud, list):
        aud_ok = client_id in aud
    else:
        aud_ok = aud == client_id
    if not aud_ok:
        return None, "Invalid token audience."
    if not info.get("email_verified"):
        return None, "Google email is not verified."
    email = info.get("email")
    if not email:
        return None, "Google account has no email address."
    return {
        "email": str(email).strip().lower(),
        "name": (info.get("name") or str(email).split("@")[0]).strip(),
        "photoURL": info.get("picture"),
    }, None


# =========================================================
# AUTH
# =========================================================
@app.route("/auth/signup", methods=["POST"])
def auth_signup():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""
    name = data.get("name")

    if not email or not password:
        return jsonify({"success": False, "error": "Email ve şifre zorunlu"}), 400
    email_error = validate_email_address(email)
    if email_error:
        return jsonify({"success": False, "error": email_error}), 400
    if len(password) < 6:
        return jsonify({"success": False, "error": "Şifre en az 6 karakter olmalı"}), 400

    ip = get_client_ip()
    now = datetime.utcnow()
    attempts = auth_service.signup_attempts
    cutoff = now - timedelta(minutes=10)
    if attempts is not None:
        recent = attempts.count_documents({"ip": ip, "created_at": {"$gte": cutoff}})
        if recent >= 5:
            return jsonify({"success": False, "error": "Too many signup attempts. Please try again later."}), 429
        attempts.insert_one({"ip": ip, "created_at": now})
    else:
        history = [stamp for stamp in auth_service.signup_attempts_memory.get(ip, []) if stamp >= cutoff]
        if len(history) >= 5:
            return jsonify({"success": False, "error": "Too many signup attempts. Please try again later."}), 429
        auth_service.signup_attempts_memory[ip] = history + [now]

    result, status = auth_service.signup(email, password, name)
    return jsonify(result), status


@app.route("/auth/verify-email", methods=["POST"])
def auth_verify_email():
    token = (request.get_json(silent=True) or {}).get("token")
    ip = get_client_ip()
    result, status = auth_service.verify_email(token, ip)
    return jsonify(result), status


@app.route("/auth/resend-verification", methods=["POST"])
def auth_resend_verification():
    data = request.get_json(silent=True) or {}
    email = data.get("email") or ""
    if not email:
        return jsonify({"success": False, "error": "Email is required."}), 400
    result, status = auth_service.resend_verification(email)
    return jsonify(result), status


@app.route("/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""

    if not email or not password:
        return jsonify({"success": False, "error": "Email ve şifre zorunlu"}), 400

    result, status = auth_service.login(email, password)
    return jsonify(result), status


@app.route("/auth/google", methods=["POST"])
def auth_google():
    if auth_service.users is None:
        return jsonify({"success": False, "error": "Veritabanı bağlantısı yok"}), 503

    data = request.get_json(silent=True) or {}
    credential = data.get("credential") or ""
    if not credential:
        logger.warning("auth.google: missing_body_credential")
        return jsonify({"success": False, "error": "Google kimlik jetarı eksik."}), 400

    profile, err = verify_google_id_token(credential)
    if err:
        return jsonify({"success": False, "error": err}), 401

    email = profile["email"]
    name = profile["name"]
    photoURL = profile.get("photoURL")
    now = datetime.utcnow()

    user = auth_service.users.find_one({"email": email})
    if not user:
        # New user: create record, email already verified by Google.
        user_id = str(uuid.uuid4())
        doc = {
            "_id": user_id,
            "email": email,
            "name": name or email.split("@")[0],
            "photoURL": photoURL,
            "password_hash": None,  # OAuth-only — no password login via /auth/login
            "created_at": now,
            "is_verified": True,
            "verification_token_hash": None,
            "verification_expires_at": None,
            "verification_last_sent_at": None,
            "oauth_provider": "google",
        }
        auth_service.users.insert_one(doc)
        user = auth_service.users.find_one({"_id": user_id})
    else:
        # Existing user: Google verified ownership of this exact Gmail address.
        update = {"$set": {"is_verified": True, "oauth_provider": "google"}}
        if photoURL:
            update["$set"]["photoURL"] = photoURL
        if not user.get("name"):
            update["$set"]["name"] = name or email.split("@")[0]
        unset_keys = []
        for key in ("verification_token_hash", "verification_expires_at", "verification_last_sent_at"):
            if key in user:
                unset_keys.append(key)
        if unset_keys:
            update["$unset"] = {key: "" for key in unset_keys}
        auth_service.users.update_one({"_id": user["_id"]}, update)
        user = auth_service.users.find_one({"_id": user["_id"]})

    token = str(uuid.uuid4())
    auth_service.sessions.insert_one({
        "token": token,
        "user_id": user["_id"],
        "created_at": now,
    })

    return jsonify({"success": True, "token": token, "user": auth_service._public_user(user)}), 200


@app.route("/auth/me", methods=["GET"])
def auth_me():
    token = get_bearer_token()
    token_user = auth_service.get_token_user(token)
    if token_user and token_user.get("is_verified") is not True:
        return jsonify({"success": False, "error": "EMAIL_NOT_VERIFIED", "email": token_user.get("email")}), 403
    user = auth_service.verify_token(token)
    if not user:
        return jsonify({"success": False, "error": "Geçersiz veya süresi dolmuş token"}), 401
    return jsonify({"success": True, "user": auth_service._public_user(user)}), 200


@app.route("/auth/logout", methods=["POST"])
def auth_logout():
    token = get_bearer_token() or (request.get_json(silent=True) or {}).get("token", "")
    result, status = auth_service.logout(token)
    return jsonify(result), status


@app.route("/auth/profile", methods=["PUT"])
def auth_profile():
    token = get_bearer_token()
    user = auth_service.verify_token(token)
    if not user:
        return jsonify({"success": False, "error": "Geçersiz veya süresi dolmuş token"}), 401
    if user.get("is_verified") is not True:
        return jsonify({"success": False, "error": "EMAIL_NOT_VERIFIED"}), 403

    data = request.get_json(silent=True) or {}
    result, status = auth_service.update_profile(
        user["_id"], data.get("name"), data.get("photoURL")
    )
    return jsonify(result), status


# =========================================================
# QUOTA
# =========================================================
@app.route("/api/quota", methods=["GET"])
def api_quota():
    # Strict auth gate: anonymous callers have zero quota.
    token = get_bearer_token()
    user = auth_service.verify_token(token) if token else None
    if not user:
        return jsonify({
            "remaining": 0,
            "used": 0,
            "limit": 0,
            "reset_at": quota_service._next_utc_midnight(),
            "auth_required": True,
        }), 200
    if user.get("is_verified") is not True:
        return jsonify({"remaining": 0, "used": 0, "limit": 0, "auth_required": True, "error": "EMAIL_NOT_VERIFIED"}), 403

    data = {"session_id": request.args.get("session_id", "")}
    if quota_service._is_admin():
        return jsonify({
            "remaining": quota_service.limit,
            "used": 0,
            "limit": quota_service.limit,
            "reset_at": quota_service._next_utc_midnight(),
            "bypass": True,
        }), 200

    client_key = quota_service._client_key(data)
    used, _ = quota_service.get_usage(client_key)
    return jsonify({
        "remaining": max(0, quota_service.limit - used),
        "used": used,
        "limit": quota_service.limit,
        "reset_at": quota_service._next_utc_midnight(),
    }), 200


# =========================================================
# CHAT (strict auth gate + quota)
# =========================================================
def _chat_handler():
    data = request.get_json(silent=True) or {}
    user_message = (data.get("message") or "").strip()
    session_id = data.get("session_id", "default")

    if not user_message:
        return jsonify({"success": False, "error": "Message cannot be empty"}), 400

    # 1) Strict auth gate — anonymous/unauthenticated users get HTTP 401.
    token = get_bearer_token()
    user = auth_service.verify_token(token) if token else None
    if not user:
        return jsonify({
            "success": False,
            "error": "Authentication required. Please log in or register to ask questions.",
            "quota": {"remaining": 0, "limit": 0, "reset_at": None, "error": "Auth required"},
        }), 401
    if user.get("is_verified") is not True:
        return jsonify({"success": False, "error": "EMAIL_NOT_VERIFIED", "message": "Please verify your email address before using chat.", "quota": {"remaining": 0, "used": 0, "limit": 0}}), 403

    # 2) Quota check — authenticated users get the daily limit (UTC reset).
    if quota_service._is_admin():
        quota_payload = {
            "remaining": quota_service.limit,
            "used": 0,
            "limit": quota_service.limit,
            "reset_at": quota_service._next_utc_midnight(),
            "bypass": True,
        }
    else:
        allowed, quota_payload = quota_service.check(data)
        if not allowed:
            return jsonify({
                "success": False,
                "error": quota_payload["error"],
                "quota": quota_payload,
            }), 429

    # 3) Load history from MongoDB.
    history = auth_service.get_chat_history(session_id)

    # 4) RAG: detect every mentioned coin and build citations.
    metrics_list = crypto_service.get_all_metrics_for_message(user_message)
    sources = []
    if metrics_list:
        coin_names = ", ".join(m["symbol"] for m in metrics_list)
        provider = ", ".join(sorted({m["source"].replace(" (live)", "") for m in metrics_list}))
        sources.append(
            f"{provider} — {coin_names}/USD daily market data ({metrics_list[0]['last_updated']})"
        )
        indicators = "; ".join(
            f"{m['symbol']}: RSI(14) {m['rsi']}, volatility {m['volatility']}%"
            for m in metrics_list
        )
        sources.append(f"Technical indicators: {indicators}")
        sources.append(f"Google Gemini analysis ({crypto_service._working_model or Config.MODEL_ID})")

    # 5) Generate the reply, then consume one question on success.
    bot_reply = crypto_service.chat(user_message, history)
    quota_payload = quota_service.consume(data)

    history.append({"role": "user", "content": user_message})
    history.append({"role": "assistant", "content": bot_reply})
    auth_service.save_chat_history(session_id, history)

    return jsonify({
        "success": True,
        "reply": bot_reply,
        "sources": sources,
        "session_id": session_id,
        "quota": quota_payload,
        "timestamp": datetime.utcnow().isoformat(),
    }), 200


@app.route("/api/chat", methods=["POST"])
def api_chat():
    return _chat_handler()


# Backward-compatible alias for older clients
@app.route("/chat", methods=["POST"])
def chat():
    return _chat_handler()


@app.route("/chat/history", methods=["GET"])
def chat_history():
    session_id = request.args.get("session_id", "default")
    messages = auth_service.get_chat_history(session_id)
    return jsonify({"success": True, "messages": messages}), 200


# =========================================================
# METRICS
# =========================================================
@app.route("/metrics", methods=["GET"])
def metrics():
    coin = request.args.get("coin", "bitcoin")
    m = crypto_service.get_coin_metrics(coin)
    if not m:
        return jsonify({"success": False, "error": f"No data available for {coin}"}), 503
    return jsonify({"success": True, "data": m}), 200


@app.route("/metrics/all", methods=["GET"])
def metrics_all():
    results = {}
    for cg_id in crypto_service.coin_data:
        m = crypto_service.get_coin_metrics(cg_id)
        if m:
            results[cg_id] = m
    return jsonify({"success": True, "data": results}), 200


# =========================================================
# RESET (chat)
# =========================================================
@app.route("/reset", methods=["POST"])
def reset():
    data = request.get_json(silent=True) or {}
    session_id = data.get("session_id", "default")
    auth_service.clear_chat_history(session_id)
    return jsonify({"success": True, "message": "Conversation reset"}), 200


# =========================================================
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=Config.PORT)
