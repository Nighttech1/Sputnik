"""Synthesize optional Telegram voice replies with the configured speech API."""

import os

import httpx


async def synthesize_voice(text: str) -> bytes:
    api_key = os.environ["OPENAI_API_KEY"]
    base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    async with httpx.AsyncClient(timeout=25.0) as client:
        response = await client.post(
            f"{base_url}/audio/speech",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": "gpt-4o-mini-tts",
                "voice": "nova",
                "input": text[:1500],
                "instructions": "Говори на русском, спокойно, естественно и по делу.",
                "response_format": "opus",
            },
        )
        response.raise_for_status()
    return response.content
