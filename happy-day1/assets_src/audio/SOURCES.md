# 声音来源登记

`assets/audio/` 里是游戏用的最终文件，没选中的配乐和老板音色在 `assets_src/audio/candidates/`。每个文件都由下面三类来源加工而成。加工步骤写在 `tools/audio_build.py`（叫声与音效）、`tools/audio_music.py`（配乐）、`tools/audio_boss.py`（老板），重跑即可复现。各键的音量倍数由 `tools/audio_mix.py` 测量后写进 `assets/audio/mix.json`。

## 一、外部录音（全部 CC0）

来自 Internet Archive。授权依据是每个条目元数据里的 `licenseurl`，六个文件所在的条目都是 `https://creativecommons.org/publicdomain/zero/1.0/`（CC0 1.0，可商用、可修改、不要求署名）。查证日期 2026-12-29。

| 本地文件（`assets_src/audio/cc0/`） | 原始文件名 | 条目页 | 用在 |
|---|---|---|---|
| `R01_50_Dog_Playing.flac` | R01-50-Dog Playing.flac | https://archive.org/details/Red_Library_Animals_Dogs | bark1 bark2 bark3 bark_double yip |
| `TDC_Jasper_Whimper.flac` | ANIMALS/DOG/ANMLDog_Jasper Whimper_The Designer's Choice_GNRL1.flac | https://archive.org/details/Designers-Choice-Collection-Animals （作者 Nicholas A. Judy） | whimper1 |
| `TDC_Dog_Whimpering.flac` | ANIMALS/DOG/ANMLDog_Dog Whimpering, Sneeze at End_The Designer's Choice_GNRL1.flac | 同上 | whimper2 |
| `R10_55.flac` | R10-55-Slow Confident Footsteps.flac | https://archive.org/details/Red_Library_Footsteps_2 | steps step1 |
| `G32_11.flac` | G32-11-Sparks from Panel.flac | https://archive.org/details/GOLD_TAPE_32_Electricity | glitch |
| `TOONBoing.flac` | BOING/TOONBoing_Large spring snaps with a twang_CS_USC.flac | https://archive.org/details/SSE_Library_CARTOON | squeak |

## 二、模型生成（模型广场与配音服务）

生成时用的提示词、任务号在 `assets_src/audio/gen/*.meta.json`、`assets_src/audio/music/*.meta.json` 和 `tools/audio_gen.py`，每次调用记在 `assets_src/audio/calls.jsonl`。

| 模型 | 用在 |
|---|---|
| doubao-seed-audio-1-5-261128（文字生成音效） | awoo1 awoo2 growl pant sniff munch yawn snore；paper shutter tear ink keys pickup door crunch cheer whoosh card slide_next boing paw_pat stamp |
| suno-v6（纯音乐） | m_main（候选 C）、m_rush（候选 A）、m_end（候选 A）；候选 m_main_a m_main_b m_main_c m_rush_a m_rush_b m_end_a m_end_b |
| 火山引擎 seed-tts-2.0（官方音色） | boss_l1 boss_l2 boss_l3（音色「高冷沉稳」）；候选 boss_a 高冷沉稳，boss_b 醇厚低音，boss_c 胡子叔叔 |

模型生成的内容能否公开使用、商用，以各平台的服务条款为准，这里没有逐条核对条款。

## 三、本地用代码合成（没有外部素材）

ui_tap notify msg_in msg_send recall beep_ok beep_no tick wipe；stamp 里低沉的那一层也是合成的。

## 查过但没有使用

- Freesound：站点规则禁止自动程序访问，没有下载任何内容。
- BigSoundBank：站点规则要求程序不要抓取音频，没有下载任何内容。
