#!/usr/bin/env python3
"""Generate raw dog sounds, sound effects and music through the marketplace. Results are cached; never prints credentials.

  ../game/.venv/bin/python -B tools/audio_gen.py <group or job name> [...]      groups: dog sfx music
"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio_api as A  # noqa: E402

SFX_MODEL, MUSIC_MODEL = "doubao-seed-audio-1-5-261128", "suno-v6"
SFX_PARAMS = {"output_format": "wav", "sample_rate": "44100"}
MUSIC_PARAMS = {"mv": "v6", "make_instrumental": "instrumental"}

DRY = ("专业拟音素材，近距离收音，声音干净清楚，录音环境非常安静，没有混响，没有背景噪声。"
       "全程没有人说话，没有人声模仿，没有音乐。")
DOG = ("真实的宠物录音。主角是一只体重三公斤的成年马尔济斯犬，小型犬，嗓音又高又细又脆，很可爱。" + DRY)

DOG_JOBS = {
    "dog_bark": DOG + "它依次叫十声，每一声都是单独的一下短促清脆的「汪」，精神饱满，像看到主人时打招呼；每两声之间有大约一秒半的完全安静。",
    "dog_bark_b": DOG + "它坐在麦克风前面叫。只有单声的吠叫，一声一声分开，一共十声，每声不到半秒，音调高、尖、亮，每声之间安静一秒以上。",
    "dog_double": DOG + "它连着叫两声「汪汪」，很快很兴奋，然后安静两秒，再连着叫两声「汪汪」。这样重复六组。",
    "dog_awoo": DOG + "它在撒娇抱怨，发出低声的「嗷呜」，带拐弯的小狼嚎，声音不大，软软的、委委屈屈的，每一声大约一秒，中间安静两秒，一共八声。",
    "dog_awoo_b": DOG + "它仰着头小声学狼嚎，发出「嗷呜嗷呜」的声音，奶声奶气，音调先升高再滑下来，每次一到两秒，中间完全安静两秒，一共六次。",
    "dog_whimper": DOG + "它闭着嘴从鼻子里发出细细的哼唧声，像在撒娇求人，「嗯嗯嗯」一样的高音呜咽，每次大约一秒，中间安静一秒半，一共八次。",
    "dog_growl": DOG + "它咬着一块布和人玩拔河，喉咙里持续发出「呜噜呜噜」的低吼声，是玩耍时的闹着玩的声音，不凶，一直持续二十秒，中间不停。",
    "dog_pant": DOG + "它刚跑完步，张着嘴吐着舌头快速哈气，「哈哈哈哈」地喘，节奏均匀而快，连续十五秒，没有叫声。",
    "dog_sniff": DOG + "它把鼻子凑近地面，快速地嗅来嗅去，一小串一小串急促的吸鼻子声，每串大约一秒，中间停一秒，一共六串，没有叫声。",
    "dog_munch": DOG + "它在吃酥脆的小饼干，嘴巴吧唧吧唧地嚼，有清脆的咀嚼声和舔嘴巴的湿润声，节奏均匀，连续二十秒，没有叫声。",
    "dog_yawn": DOG + "它困了，张大嘴打哈欠，先吸一口气，然后发出一声细长的、音调往上拐的「啊呜」尖细尾音，最后合上嘴舔一下。每次大约一秒半，中间安静两秒，一共六次。",
    "dog_snore": DOG + "它趴着睡熟了，轻轻地打呼噜，吸气时有细细的呼噜声，呼气时有轻轻的噗气声，节奏缓慢均匀，每次呼吸大约两秒半，连续二十五秒。",
    "dog_yip": DOG + "它开心极了，发出非常短、非常高、非常尖的「呀」「叽」一样的兴奋小短叫，每声只有零点二秒左右，每声之间安静一秒，一共十声。",
}

# Second round: no onomatopoeia in the prompt. Spelling the sound out made the model act like a person imitating a dog.
WILD = ("A real field recording from a professional animal sound library. No people, no human voice, no human imitation, no music, no background noise, "
        "very close microphone, completely dry quiet room. The only animal is one tiny three kilogram Maltese lap dog with a small, high, bright voice. ")
DOG_JOBS.update({
    "dog2_growl": WILD + "The little dog is holding a rope toy in its teeth and pulling: a continuous, low volume, rattling play growl made deep in a very small throat, "
                         "rumbling with fast vibration, going slightly up and down with each tug, playful, mouth closed on the toy, about fifteen seconds without pause. No barking, no screaming.",
    "dog2_growl_b": WILD + "Steady soft playful growling of a toy breed puppy during tug of war, a purring throaty rattle, mouth full, breath through the nose between pulls. "
                           "Fifteen seconds. No barks, no yelps.",
    "dog2_awoo": WILD + "The little dog quietly 'talks back' to its owner: a soft low half howl that starts low, bends up and falls again, mouth almost closed, slightly grumbling, "
                        "each one about one second, two seconds of silence between them, six times. No barking, no crying, no cat like sound.",
    "dog2_awoo_b": WILD + "A tiny puppy tries to howl for the first time: a short, gentle, wavering howl, round open mouth, smooth pitch curve up then down, calm, not sad, not shrill, "
                          "one and a half seconds each, two seconds of silence between, six times.",
    "dog2_whimper": WILD + "The little dog begs for a treat with its mouth closed: thin, soft nasal whines through the nose, short, slightly trembling, gentle, never shrill, "
                           "each about half a second to one second, one and a half seconds of silence between, eight times.",
    "dog2_yawn": WILD + "The sleepy little dog yawns wide: an airy breath in, then a small high squeak sliding upward at the end of the yawn, then the mouth closes with a tiny lick. "
                        "About one and a half seconds, two seconds of silence, repeated six times.",
    "dog2_snore": WILD + "The little dog is fast asleep on a cushion and snores softly: a small gentle rattling snore on every breath in, a light puff of air on every breath out, slow and regular, "
                         "one full breath every two and a half seconds, for twenty five seconds.",
    "dog2_munch": WILD + "The little dog crunches small dry biscuits with its tiny teeth: light, crisp, quick crunching and chewing, small dry crumbs cracking, a few soft licks of the lips, "
                         "even rhythm of about four bites per second, for fifteen seconds. Not wet, not slurping.",
})

DOG_JOBS.update({
    "dog3_sniff": "Isolated foley recording for a wildlife documentary: the wet nose of a small dog sniffing the floor right in front of the microphone. Only quick, light, airy nasal sniffs "
                  "in short bursts of five to eight sniffs, breath noise only. The animal never uses its voice. No talking, no person, no music, no background noise. "
                  "Six bursts, one second of silence between bursts.",
    "dog3_yawn": "Isolated recording from an animal sound library: a sleepy puppy yawning. Quiet airy inhale, then a tiny thin squeak that glides up and fades out, then a soft lip smack. "
                 "Gentle and quiet, not a scream, not a howl. No person, no human voice, no music, no background noise. Five yawns, two seconds of silence between them.",
    "dog3_growl": "Isolated recording from an animal sound library: a toy terrier playing tug with a sock. A low steady rolling growl, like a small motor purring in the throat, "
                  "with short breaths between, never opening the mouth, never barking, never screaming. Quiet and playful. No person, no human voice, no imitation, no music. Fifteen seconds.",
    "dog3_snore": "Isolated recording from an animal sound library: a pug puppy sleeping, light nasal snoring, small and soft, high pitched snuffly inhale, tiny puff on the exhale, regular rhythm, "
                  "peaceful. No person, no human snoring, no music, no background noise. Twenty seconds.",
})

SFX = "手机小游戏的音效素材。" + DRY
SFX_JOBS = {
    "sfx_paper": SFX + "一张纸轻轻落到木头桌面上，并滑动一小下，声音轻快。每次约半秒，中间安静一秒半，一共六次。",
    "sfx_stamp": SFX + "一枚木柄公章用力盖在桌上的文件上，「咚」的一声，短、实、有分量，带一点纸张声。每次不到半秒，中间安静一秒半，一共六次。",
    "sfx_shutter": SFX + "单反相机按下快门，「咔嚓」一声，清脆利落。每次不到半秒，中间安静一秒半，一共六次。",
    "sfx_squeak": SFX + "捏一下橡胶宠物发声玩具，「吱」的一声，短促、可爱、音调高。每次约零点三秒，中间安静一秒半，一共八次。",
    "sfx_tear": SFX + "一张纸的角被快速撕掉一小块，「嘶啦」一声。每次约零点五秒，中间安静一秒半，一共六次。",
    "sfx_ink": SFX + "软软湿湿的海绵印泥被轻轻按了一下，有一点黏糊糊的「啪叽」声，很轻很短。每次约零点三秒，中间安静一秒半，一共八次。",
    "sfx_paw_pat": SFX + "小狗柔软的肉垫爪子拍在放着纸的桌面上，「啪嗒」一声，轻、软、短。每次约零点二秒，中间安静一秒，一共十次。",
    "sfx_keys": SFX + "两只手掌在笔记本电脑键盘上胡乱拍打，一阵噼里啪啦的按键声，连续按下二十来个键。每次约一点二秒，中间安静两秒，一共五次。",
    "sfx_steps": SFX + "一个体重较重的中年男人穿着硬底皮鞋，走在安静的办公楼走廊的硬地砖上，从远处慢慢走近，步伐沉稳均匀，大约每零点七秒一步，脚步声从很轻逐渐变得很响很近，最后停下。全程大约十一秒，中间不停。",
    "sfx_wipe": SFX + "拿一块湿抹布在光滑桌面上快速来回擦两下，「吱咕吱咕」。每次约零点六秒，中间安静一秒半，一共六次。",
    "sfx_door": SFX + "办公室的门被推开：先是门把手转动「咔哒」一声，接着门轴轻轻「吱呀」一声打开。每次约一点五秒，中间安静两秒，一共四次。",
    "sfx_crunch": SFX + "皮鞋踩在一块酥脆的小饼干上，「咔嚓」一声碎掉。每次约零点四秒，中间安静一秒半，一共八次。",
    "sfx_cheer": "办公室里十几个同事突然听到好消息，一起欢呼「耶」，有鼓掌和一两声口哨，热闹、开心。录音清楚，没有音乐，没有旁白，没有任何人说完整的句子。欢呼持续大约三秒，然后安静两秒，再来一次，一共三次。",
    "sfx_glitch": SFX + "老式投影仪线路接触不良，画面闪烁时发出的电流「滋滋」声，断断续续，很短。每次约零点六秒，中间安静一秒半，一共六次。",
    "sfx_slide": SFX + "老式幻灯片投影机切换到下一张，「咔嗒」一声机械声，短促。每次约零点四秒，中间安静一秒半，一共六次。",
    "sfx_card": SFX + "一张塑料工牌卡片快速滑过桌面然后卡进卡套，「唰，嗒」。每次约零点五秒，中间安静一秒半，一共六次。",
    "sfx_pickup": SFX + "手快速从桌上抓起一叠纸，轻快的「唰」一声。每次约零点三秒，中间安静一秒半，一共八次。",
    "sfx_whoosh": SFX + "一个东西快速从耳边划过的「嗖」声，轻、柔、短，卡通感。每次约零点四秒，中间安静一秒半，一共八次。",
    "sfx_boing": SFX + "卡通弹簧门挡被拨了一下，「嘣嗯嗯」地弹动，滑稽、短。每次约零点七秒，中间安静一秒半，一共六次。",
}

FOLEY = ("Isolated foley sound effect from a professional library, very close microphone, dry, clean, no reverb, no background noise. No people, no voice, no scream, no music. ")
SFX_JOBS.update({
    "sfx2_squeak": FOLEY + "A small hollow rubber dog toy with a plastic reed squeaker inside is squeezed once and released: a nasal, reedy, comic squeak followed by a softer reverse squeak as air goes back in. "
                           "About 0.4 seconds each, one and a half seconds of silence between, eight times.",
    "sfx2_wipe": FOLEY + "A dry microfiber cloth rubs quickly back and forth on a smooth wooden desk, three short strokes, soft friction with a tiny rubbery squeak, no water, no liquid. "
                         "About 0.6 seconds each, one and a half seconds of silence between, six times.",
    "sfx2_paw_pat": FOLEY + "One soft padded puppy paw pats once on a sheet of paper lying on a table: a gentle, muted, fleshy thud with a slight paper crinkle. Not wood, not a knock, no click. "
                            "About 0.2 seconds each, one second of silence between, ten times.",
    "sfx2_glitch": FOLEY + "Electrical short circuit in an old projector: a short buzzing electric zap with irregular crackling sparks and a mains hum stutter, cutting in and out. "
                           "About 0.6 seconds each, one and a half seconds of silence between, six times.",
    "sfx2_boing": FOLEY + "A coiled spring door stopper is flicked: a metallic twangy wobbling boing that slows down, comic. About 0.8 seconds each, one and a half seconds of silence between, five times.",
})

TAIL = (" Instrumental only: no vocals, no humming, no spoken words, no crowd, no animal sounds. Light percussion only, no heavy bass drop, "
        "no big intro, no build up, no big ending: the same groove from the first bar to the last, steady dynamics, seamless game loop. "
        "The melody instrument is bright and upfront in the middle and high register so it stays clear on a small phone speaker.")
MUSIC_JOBS = {
    "m_main_pizz": "Playful office comedy theme for a cute mobile game about a tiny white puppy on his first day at work. Bouncy pizzicato strings, "
                   "a cheerful human style whistle lead melody, finger snaps, light brushed snare, small upright bass. Major key, around 112 BPM. "
                   "Mischievous, cute, tidy, catchy eight bar tune." + TAIL,
    "m_main_uke": "Sunny, silly loop for a cute mobile game about a tiny white puppy on his first day in an office. Strummed ukulele, bright glockenspiel and "
                  "toy xylophone playing a simple catchy melody, hand claps, shaker, little melodica answers. Major key, around 116 BPM. "
                  "Childlike, warm, funny, never annoying." + TAIL,
    "m_main_jazz": "Light swinging comedy jazz loop for a cute mobile game about a tiny white puppy wandering around an office. Muted trumpet and clarinet trade a "
                   "cheeky catchy melody, bright piano comping, walking upright bass, brushed drums with a soft swing. Major key, around 126 BPM. "
                   "Elegant, witty, relaxed, like an old cartoon coffee break." + TAIL,
    "m_rush_a": "Funny panic music for a cute mobile game: a tiny puppy has caused chaos in the office and everyone hurries to clean up before the boss walks in. "
                "Fast tiptoeing pizzicato strings, bouncing bassoon, staccato clarinet, xylophone runs, woodblock ticking like a clock, light snare. "
                "Minor key but comic, around 150 BPM. Slapstick hurry, never scary or dark." + TAIL,
    "m_rush_b": "Comic chase loop, silent movie style: ragtime piano and xylophone racing together, pizzicato bass, woodblock and light snare, little clarinet trills. "
                "Around 160 BPM, cheeky and breathless, a puppy running around an office with everybody behind him. Funny tension, never scary." + TAIL,
    "m_end_a": "Warm, satisfied closing theme for a cute mobile game: end of the first working day, evening sunlight at the office door, a tiny white puppy trots home happily. "
               "Fingerpicked acoustic guitar, soft felt piano, gentle glockenspiel melody, light shaker, warm strings underneath. Major key, around 92 BPM. "
               "Tender, content, smiling." + TAIL,
    "m_end_b": "Cozy ukulele and whistle closing theme for a cute mobile game: the working day is over and a tiny white puppy walks home into the sunset. "
               "Soft ukulele, relaxed whistled melody, gentle upright bass, brushed drums, a few celesta notes. Major key, around 88 BPM. "
               "Warm, relaxed, a little nostalgic, happy." + TAIL,
}


def run(name):
    try:
        return _run(name)
    except Exception as ex:  # one dropped connection must not cancel the other jobs; rerun resumes from the saved task id
        return name, {"state": "retry_later", "error": f"{type(ex).__name__}: {str(ex)[:100]}"}


def _run(name):
    if name in MUSIC_JOBS:
        m = A.media(name, MUSIC_MODEL, MUSIC_JOBS[name], MUSIC_PARAMS, A.SRC / "music")
    else:
        m = A.media(name, SFX_MODEL, {**DOG_JOBS, **SFX_JOBS}[name], SFX_PARAMS, A.SRC / "gen")
    return name, {k: m.get(k) for k in ("state", "cost", "seconds", "files", "error", "cached")}


if __name__ == "__main__":
    groups = {"dog": DOG_JOBS, "dog2": [k for k in DOG_JOBS if k.startswith("dog2")], "dog3": [k for k in DOG_JOBS if k.startswith("dog3")], "sfx": SFX_JOBS, "sfx2": [k for k in SFX_JOBS if k.startswith("sfx2")], "music": MUSIC_JOBS}
    names = []
    for a in sys.argv[1:] or sys.exit(__doc__):
        names += list(groups[a]) if a in groups else [a]
    with ThreadPoolExecutor(5) as ex:
        for n, st in ex.map(run, names):
            print(n, st, flush=True)
