/**
 * Test fixture (never imported by the application): the exact
 * `capabilities` of a `GET /voices/context` body, generated offline from
 * `voice_capabilities(VoiceCapabilityRegistry(), CallerVoiceState())` with no
 * caller and no Fish Audio configuration: one entry per provider (ElevenLabs
 * healthy on narration, call and preview; Fish listed but unavailable),
 * consent `voice-v2`, the fail-open status and the always-present (all-off)
 * safeguards. Each surface carries the D18 `steps` and the `user_editable` map
 * (which also lists the `emotion` key the adapter ignores). No entry lists an
 * `admin_lab` surface.
 */
export const BFF_R0_BODY = {
    "providers": [
        {
            "provider": "elevenlabs",
            "profile_id": "elevenlabs",
            "label": "ElevenLabs",
            "surfaces": {
                "narration": {
                    "controls": [
                        "stability",
                        "similarity_boost",
                        "emotion"
                    ],
                    "ranges": {
                        "stability": [
                            0.0,
                            1.0
                        ],
                        "similarity_boost": [
                            0.0,
                            1.0
                        ]
                    },
                    "defaults": {
                        "stability": 0.5,
                        "similarity_boost": 0.75
                    },
                    "steps": {
                        "stability": 0.05,
                        "similarity_boost": 0.05
                    },
                    "user_editable": {
                        "stability": true,
                        "similarity_boost": true,
                        "emotion": true
                    },
                    "supports_emotion": true,
                    "supports_speed": false,
                    "max_chars": 1200,
                    "max_turn_chars": 2500,
                    "healthy": true,
                    "unavailable_reason": null
                },
                "call": {
                    "controls": [
                        "stability",
                        "similarity_boost",
                        "emotion"
                    ],
                    "ranges": {
                        "stability": [
                            0.0,
                            1.0
                        ],
                        "similarity_boost": [
                            0.0,
                            1.0
                        ]
                    },
                    "defaults": {
                        "stability": 0.5,
                        "similarity_boost": 0.75
                    },
                    "steps": {
                        "stability": 0.05,
                        "similarity_boost": 0.05
                    },
                    "user_editable": {
                        "stability": true,
                        "similarity_boost": true,
                        "emotion": true
                    },
                    "supports_emotion": true,
                    "supports_speed": false,
                    "max_chars": 1200,
                    "max_turn_chars": null,
                    "healthy": true,
                    "unavailable_reason": null
                },
                "preview": {
                    "controls": [
                        "stability",
                        "similarity_boost",
                        "emotion"
                    ],
                    "ranges": {
                        "stability": [
                            0.0,
                            1.0
                        ],
                        "similarity_boost": [
                            0.0,
                            1.0
                        ]
                    },
                    "defaults": {
                        "stability": 0.5,
                        "similarity_boost": 0.75
                    },
                    "steps": {
                        "stability": 0.05,
                        "similarity_boost": 0.05
                    },
                    "user_editable": {
                        "stability": true,
                        "similarity_boost": true,
                        "emotion": true
                    },
                    "supports_emotion": true,
                    "supports_speed": false,
                    "max_chars": 1200,
                    "max_turn_chars": null,
                    "healthy": true,
                    "unavailable_reason": null
                }
            },
            "languages": [],
            "output_format": "mp3_44100_128",
            "operations": [
                "preview",
                "narration",
                "call"
            ],
            "models": [
                {
                    "model_id": "eleven_v4",
                    "label": "v4",
                    "settings": [
                        "similarity_boost",
                        "stability"
                    ],
                    "supports_emotion": true,
                    "supports_direction": false,
                    "supports_pronunciation": false,
                    "supports_scoped_delivery": false,
                    "surfaces": [
                        "preview",
                        "narration",
                        "admin_lab"
                    ]
                },
                {
                    "model_id": "eleven_v4_turbo",
                    "label": "v4 Turbo",
                    "settings": [
                        "similarity_boost",
                        "stability"
                    ],
                    "supports_emotion": true,
                    "supports_direction": false,
                    "supports_pronunciation": false,
                    "supports_scoped_delivery": false,
                    "surfaces": [
                        "call"
                    ]
                }
            ]
        },
        {
            "provider": "fish_audio",
            "profile_id": "fish_drama_3",
            "label": "Fish Audio",
            "surfaces": {
                "preview": {
                    "controls": [],
                    "ranges": {},
                    "defaults": {},
                    "steps": {},
                    "user_editable": {},
                    "supports_emotion": true,
                    "supports_speed": false,
                    "max_chars": 1200,
                    "max_turn_chars": null,
                    "healthy": false,
                    "unavailable_reason": "provider_unavailable"
                },
                "narration": {
                    "controls": [],
                    "ranges": {},
                    "defaults": {},
                    "steps": {},
                    "user_editable": {},
                    "supports_emotion": true,
                    "supports_speed": false,
                    "max_chars": 1200,
                    "max_turn_chars": 2500,
                    "healthy": false,
                    "unavailable_reason": "provider_unavailable"
                }
            },
            "languages": [],
            "output_format": "mp3_44100_128",
            "operations": [
                "preview",
                "narration"
            ],
            "models": [
                {
                    "model_id": "drama-3",
                    "label": "Drama 3",
                    "settings": [],
                    "supports_emotion": true,
                    "supports_direction": true,
                    "supports_pronunciation": true,
                    "supports_scoped_delivery": true,
                    "surfaces": [
                        "preview",
                        "narration",
                        "admin_lab"
                    ]
                },
                {
                    "model_id": "s2.1-pro",
                    "label": "S2.1 Pro",
                    "settings": [],
                    "supports_emotion": true,
                    "supports_direction": true,
                    "supports_pronunciation": true,
                    "supports_scoped_delivery": false,
                    "surfaces": [
                        "preview",
                        "narration",
                        "admin_lab"
                    ]
                }
            ]
        }
    ],
    "consent_version_required": "voice-v2",
    "status": {
        "narration_available": true,
        "calls_available": true,
        "auto_narration_paused": false
    },
    "safeguards": {
        "retention_guard": false,
        "self_harm_pause": false,
        "break_nudge_minutes": null,
        "paused_until": null
    }
}
