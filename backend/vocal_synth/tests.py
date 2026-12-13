"""Unit tests for vocal_synth parser, G2P, gamaka, and DRF endpoints."""

from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APITestCase

from .engine.g2p import FRAME_SEC, HOP, SR, align_section_phonemes
from .engine.gamaka import generate_f0_contour
from .engine.parser import parse_composition, parse_swara_token, resolve_ragam_map
from .models import VocalRenderJob

SRI_GANANATHA_JSON = {
    "title": "Sri Gananatha",
    "ragam_name": "Malahari",
    "sections": [
        {
            "title": "Pallavi-1",
            "notes": "M P D ; S+ ; S+ R+ S+ D P ;",
            "lyrics": "sri ga na - na - tha sin dhu ra -",
        },
        {
            "title": "Pallavi-2",
            "notes": "M P D ; P M G R S ;",
            "lyrics": "",
        },
    ],
    "playback_parts": [
        {
            "name": "First Speed",
            "section_order_titles": ["Pallavi-1", "Pallavi-2"],
            "notes_per_beat": 1,
            "repeat_count": 2,
        },
        {
            "name": "Second Speed",
            "section_order_titles": ["Pallavi-1"],
            "notes_per_beat": 2,
            "repeat_count": 1,
        },
    ],
}


class ParserAndEngineTests(APITestCase):
    def test_swara_parsing_octaves_and_explicit_swarasthanas(self):
        ragam_map = resolve_ragam_map("Malahari")
        self.assertEqual(parse_swara_token("S", ragam_map), ("S", 0))
        self.assertEqual(parse_swara_token("R", ragam_map), ("R", 1))
        self.assertEqual(parse_swara_token("S+", ragam_map), ("S", 12))
        self.assertEqual(parse_swara_token("+R", ragam_map), ("R", 13))
        self.assertEqual(parse_swara_token("N-", ragam_map), ("N", -1))
        self.assertEqual(parse_swara_token("G2", ragam_map), ("G", 3))

    def test_kanakangi_and_explicit_swara_intervals(self):
        kanakangi_comp = {
            "title": "Exercise 1",
            "ragam_name": "Kanakangi",
            "sections": [{"title": "Main", "notes": "S R G M P D N S+", "lyrics": ""}],
            "playback_parts": [
                {"name": "1x", "section_order_titles": ["Main"], "notes_per_beat": 1, "repeat_count": 1}
            ],
        }
        parts = parse_composition(kanakangi_comp, tonic_hz=261.6256, beat_duration_sec=0.70)
        semitones = [s.semitone_offset for s in parts[0].sections[0].spans]
        self.assertEqual(semitones, [0, 1, 2, 5, 7, 8, 9, 12])

        # Explicit swara_intervals should also override ragam_name
        custom_comp = {
            **kanakangi_comp,
            "ragam_name": "UnknownRagam",
            "swara_intervals": {"S": 0, "R": 2, "G": 4, "M": 6, "P": 7, "D": 9, "N": 11},
        }
        kalyani_parts = parse_composition(custom_comp)
        self.assertEqual(
            [s.semitone_offset for s in kalyani_parts[0].sections[0].spans],
            [0, 2, 4, 6, 7, 9, 11, 12],
        )

    def test_semicolon_and_dash_one_to_one_alignment(self):
        varnam_comp = {
            "title": "Ninnu Kori",
            "ragam_name": "Mohanam",
            "sections": [
                {
                    "title": "Pallavi",
                    "notes": "G ; G ; R ; R ; S S R R G G R R S R G R S R S D- S R G P G R S R",
                    "lyrics": "nin - ne - ko - - - ri - - - - - - - yu - - - nna - - - nu - - - ra - - -",
                }
            ],
        }
        parts = parse_composition(varnam_comp, tonic_hz=261.6256, beat_duration_sec=0.5)
        spans = parts[0].sections[0].spans
        # Total beats must equal 32
        self.assertEqual(sum(s.beats for s in spans), 32)
        # 1st 'G ;' -> 2 beats, 'nin'
        self.assertEqual((spans[0].base_swara, spans[0].beats, spans[0].syllable, spans[0].sustain_only), ("G", 2, "nin", False))
        # 2nd 'G ;' -> 2 beats, 'ne'
        self.assertEqual((spans[1].base_swara, spans[1].beats, spans[1].syllable, spans[1].sustain_only), ("G", 2, "ne", False))
        # 3rd 'R ; R ;' -> 2+2 = 4 beats on 'ko' (second span sustains without re-articulation)
        self.assertEqual((spans[2].base_swara, spans[2].beats, spans[2].syllable, spans[2].sustain_only), ("R", 2, "ko", False))
        self.assertEqual((spans[3].base_swara, spans[3].beats, spans[3].syllable, spans[3].sustain_only), ("R", 2, "ko", True))
        # 4th 'S S R R G G R R' -> 8 beats on 'ri' (only first span articulates 'ri')
        self.assertEqual((spans[4].base_swara, spans[4].beats, spans[4].syllable, spans[4].sustain_only), ("S", 1, "ri", False))
        for s in spans[5:12]:
            self.assertEqual(s.syllable, "ri")
            self.assertTrue(s.sustain_only)
        # Next syllable starts on 'S' -> 'yu'
        self.assertEqual((spans[12].base_swara, spans[12].syllable, spans[12].sustain_only), ("S", "yu", False))

    def test_notes_without_lyrics_continue_the_previous_syllable(self):
        mixed_comp = {
            "title": "Charanam + Swaram",
            "ragam_name": "Mohanam",
            "sections": [
                {
                    "title": "Mixed",
                    "notes": "G ; G ; G P G R G ; G R G R",
                    "lyrics": "Sa - nnu - tam - - -",
                }
            ],
        }
        parts = parse_composition(mixed_comp, tonic_hz=261.6256, beat_duration_sec=0.5)
        spans = parts[0].sections[0].spans
        self.assertEqual(
            [(s.base_swara, s.beats, s.syllable, s.sustain_only) for s in spans],
            [
                ("G", 2.0, "Sa", False),
                ("G", 2.0, "nnu", False),
                ("G", 1, "tam", False),
                ("P", 1, "tam", True),
                ("G", 1, "tam", True),
                ("R", 1, "tam", True),
                ("G", 2.0, "tam", True),
                ("G", 1, "tam", True),
                ("R", 1, "tam", True),
                ("G", 1, "tam", True),
                ("R", 1, "tam", True),
            ],
        )

    def test_half_note_markers_preserve_lyric_alignment_and_duration(self):
        composition = {
            "title": "Half-note alignment",
            "ragam_name": "Mohanam",
            "sections": [
                {
                    "title": "Main",
                    "notes": "S ;* R* G P",
                    "lyrics": "Ra - ra ve nu ignored",
                }
            ],
        }
        parts = parse_composition(composition, tonic_hz=261.6256, beat_duration_sec=0.5)
        spans = parts[0].sections[0].spans
        self.assertEqual(
            [(span.base_swara, span.beats, span.syllable) for span in spans],
            [("S", 1.5, "Ra"), ("R", 0.5, "ra"), ("G", 1, "ve"), ("P", 1, "nu")],
        )
        self.assertEqual(
            [span.duration_sec for span in spans],
            [0.75, 0.25, 0.5, 0.5],
        )

    def test_missing_lyrics_are_padded_with_sustain_markers(self):
        composition = {
            "title": "Missing lyrics",
            "ragam_name": "Mohanam",
            "sections": [{"title": "Main", "notes": "S R G", "lyrics": "Ra"}],
        }
        parts = parse_composition(composition, tonic_hz=261.6256, beat_duration_sec=0.5)
        spans = parts[0].sections[0].spans
        self.assertEqual(
            [(span.syllable, span.sustain_only) for span in spans],
            [("Ra", False), ("Ra", True), ("Ra", True)],
        )

    def test_parse_composition_sargam_and_speed_scaling(self):
        parts = parse_composition(SRI_GANANATHA_JSON, tonic_hz=261.6256, beat_duration_sec=0.70)
        self.assertEqual(len(parts), 2)
        p1, p2 = parts
        self.assertEqual(p1.repeat_count, 2)
        self.assertEqual(len(p1.sections), 2)

        s1_spans = p1.sections[0].spans
        self.assertAlmostEqual(s1_spans[0].duration_sec, 0.70, places=4)
        self.assertEqual(s1_spans[0].syllable, "sri")
        self.assertAlmostEqual(s1_spans[2].duration_sec, 1.40, places=4)
        self.assertEqual(s1_spans[2].syllable, "na")
        self.assertAlmostEqual(s1_spans[3].duration_sec, 1.40, places=4)
        self.assertEqual(s1_spans[3].syllable, "na")

        s2_spans = p1.sections[1].spans
        self.assertEqual([s.syllable for s in s2_spans[:3]], ["ma", "pa", "dha"])

        p2_spans = p2.sections[0].spans
        self.assertAlmostEqual(p2_spans[0].duration_sec, 0.35, places=4)

    def test_g2p_chiaki_and_pjs_alignment_and_boundary_sp(self):
        parts = parse_composition(SRI_GANANATHA_JSON, tonic_hz=261.6256, beat_duration_sec=0.70)
        spans = parts[0].sections[0].spans

        chiaki_seq = align_section_phonemes(spans, voice="female")
        self.assertEqual(chiaki_seq.phonemes[0], "SP")
        self.assertEqual(chiaki_seq.phonemes[-1], "SP")
        self.assertEqual(sum(chiaki_seq.ph_dur_frames), chiaki_seq.total_frames)
        self.assertIn("es/s", chiaki_seq.phonemes)
        self.assertIn("ja/i", chiaki_seq.phonemes)

        pjs_seq = align_section_phonemes(spans, voice="male")
        self.assertEqual(pjs_seq.phonemes[0], "SP")
        self.assertEqual(pjs_seq.phonemes[-1], "SP")
        self.assertEqual(sum(pjs_seq.ph_dur_frames), pjs_seq.total_frames)
        self.assertIn("s", pjs_seq.phonemes)
        self.assertNotIn("ja/i", pjs_seq.phonemes)

        kaaram_parts = parse_composition(
            {
                "ragam_name": "Kanakangi",
                "sections": [{"title": "Kaarams", "notes": "S R G M P", "lyrics": "aa ii uu ee oo"}],
            }
        )
        k_spans = kaaram_parts[0].sections[0].spans
        self.assertEqual(
            align_section_phonemes(k_spans, voice="female").phonemes[1:-1],
            ["ja/a", "ja/i", "ja/u", "ja/e", "ja/o"],
        )
        self.assertEqual(
            align_section_phonemes(k_spans, voice="male").phonemes[1:-1],
            ["a", "i", "u", "e", "o"],
        )

        fast_parts = parse_composition(
            {
                "ragam_name": "Malahari",
                "sections": [{"title": "Fast", "notes": "S R G M", "lyrics": "ka ri ga ma"}],
                "playback_parts": [
                    {"name": "Fast", "section_order_titles": ["Fast"], "notes_per_beat": 4, "repeat_count": 1}
                ],
            },
            beat_duration_sec=0.70,
        )
        fast_seq = align_section_phonemes(fast_parts[0].sections[0].spans, voice="female")
        syl_frames = int(round((0.70 / 4.0) / FRAME_SEC))
        self.assertLessEqual(fast_seq.ph_dur_frames[1], max(1, int(syl_frames * 0.30)))

    def test_gamaka_f0_contour_interpolates_sp_frames(self):
        parts = parse_composition(SRI_GANANATHA_JSON, tonic_hz=261.6256, beat_duration_sec=0.70)
        spans = parts[0].sections[0].spans
        seq = align_section_phonemes(spans, voice="female")

        f0_gamaka = generate_f0_contour(
            spans=spans,
            span_frame_ranges=seq.span_frame_ranges,
            total_frames=seq.total_frames,
            enable_gamakas=True,
        )
        f0_flat = generate_f0_contour(
            spans=spans,
            span_frame_ranges=seq.span_frame_ranges,
            total_frames=seq.total_frames,
            enable_gamakas=False,
        )

        self.assertEqual(f0_gamaka.shape, (seq.total_frames,))
        self.assertEqual(f0_flat.shape, (seq.total_frames,))
        self.assertTrue((f0_gamaka > 0.0).all())
        self.assertTrue((f0_flat > 0.0).all())
        self.assertEqual(SR, 44100)
        self.assertEqual(HOP, 512)


class VocalSynthAPITests(APITestCase):
    @patch("vocal_synth.views.render_composition_task.delay")
    def test_enqueue_and_poll_job(self, mock_delay):
        resp = self.client.post(
            "/api/vocal-synth/render/",
            {
                "composition_title": "Sri Gananatha",
                "composition_json": SRI_GANANATHA_JSON,
                "voice": "female",
                "tonic_hz": 261.6256,
                "enable_gamakas": True,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_202_ACCEPTED)
        job_id = resp.data["job_id"]
        self.assertEqual(resp.data["status"], VocalRenderJob.Status.PENDING)
        mock_delay.assert_called_once_with(job_id)

        detail = self.client.get(f"/api/vocal-synth/jobs/{job_id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["composition_title"], "Sri Gananatha")
        self.assertEqual(detail.data["status"], VocalRenderJob.Status.PENDING)
        self.assertTrue(detail.data["join_segments"])
        self.assertEqual(detail.data["segments"], [])

    @patch("vocal_synth.views.render_composition_task.delay")
    def test_enqueue_without_joining_segments(self, mock_delay):
        resp = self.client.post(
            "/api/vocal-synth/render/",
            {
                "composition_title": "Segments Only",
                "composition_json": SRI_GANANATHA_JSON,
                "join_segments": False,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_202_ACCEPTED)
        job_id = resp.data["job_id"]
        mock_delay.assert_called_once_with(job_id)

        detail = self.client.get(f"/api/vocal-synth/jobs/{job_id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertFalse(detail.data["join_segments"])
