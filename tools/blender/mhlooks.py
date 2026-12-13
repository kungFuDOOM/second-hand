"""Who each head is: MakeHuman morph weights, skin, eyes, brows and painted detail.

Plain Python so both vendor_makehuman.py and mhhead.py (inside Blender) can read it.

`age` blends the young (0) and old (1) macro targets, `race` weights the ethnicity targets, `weight`
goes from lean (-1) to heavy (+1), `muscle` from average (0) to maximum (1). `shape` lists detail
targets as `folder/name: weight`; names starting with `l-` or `r-` are given once as `*-`.
"""

LOOKS = {
    # Commander: older, long narrow face, hollow cheeks, high bridge, thin down turned mouth.
    'voss': dict(
        skin='old_caucasian_male', iris='grey', brows='eyebrow009', age=0.55, race={'caucasian': 1.0},
        weight=-0.45, muscle=0.2, tint=(0.95, 0.94, 0.96), hair=(150, 146, 140), hair_cover=0.85,
        shaved_temples=True,
        stubble=0.28, wrinkles=0.8, brow_color=(122, 112, 100), lids=0.12, scowl=0.3,
        shape={
            'head/head-scale-horiz-decr': 0.35, 'head/head-scale-vert-incr': 0.2, 'head/head-rectangular': 0.25,
            'cheek/*-cheek-volume-decr': 0.55, 'cheek/*-cheek-bones-incr': 0.6, 'cheek/*-cheek-inner-decr': 0.35,
            'nose/nose-hump-incr': 0.55, 'nose/nose-scale-vert-incr': 0.3, 'nose/nose-width1-decr': 0.3,
            'nose/nose-point-down': 0.25, 'chin/chin-prominent-incr': 0.3, 'chin/chin-height-incr': 0.2,
            'mouth/mouth-upperlip-volume-decr': 0.6, 'mouth/mouth-lowerlip-volume-decr': 0.35,
            'mouth/mouth-angles-down': 0.35, 'forehead/forehead-temple-decr': 0.3,
        }),
    # Merrow Watch fighter: young, oval face, broad nose, full mouth.
    'watch': dict(
        skin='young_african_male', iris='brown', brows='eyebrow008', age=0.08,
        race={'african': 0.65, 'caucasian': 0.35},
        weight=-0.15, muscle=0.5, tint=(1.34, 1.24, 1.17), hair=(34, 24, 18), hair_cover=0.55,
        stubble=0.22, wrinkles=0.12, brow_color=(30, 20, 14), lids=0.08, scowl=0.2,
        shape={
            'head/head-oval': 0.5, 'cheek/*-cheek-bones-incr': 0.45, 'cheek/*-cheek-volume-decr': 0.25,
            'chin/chin-width-decr': 0.2, 'chin/chin-prominent-incr': 0.15, 'nose/nose-scale-horiz-decr': 0.2,
            'mouth/mouth-scale-horiz-incr': 0.1, 'neck/neck-scale-horiz-incr': 0.2,
        }),
    # Salvage crew: middle aged, square and heavy, thick neck, broken-looking nose, beard shadow.
    'salvage': dict(
        skin='middleage_caucasian_male', iris='green', brows='eyebrow012', age=0.3,
        race={'caucasian': 0.6, 'asian': 0.4},
        weight=0.3, muscle=0.7, tint=(0.94, 0.86, 0.80), hair=(44, 32, 24), hair_cover=0.75,
        stubble=1.0, wrinkles=0.5, brow_color=(45, 32, 23), lids=0.14, scowl=0.3,
        shape={
            'head/head-square': 0.55, 'head/head-scale-horiz-incr': 0.2, 'chin/chin-width-incr': 0.55,
            'chin/chin-cleft-incr': 0.3, 'chin/chin-bones-incr': 0.4, 'nose/nose-width2-incr': 0.5,
            'nose/nose-point-width-incr': 0.4, 'nose/nose-hump-incr': 0.25, 'nose/nose-scale-vert-decr': 0.2,
            'neck/neck-scale-horiz-incr': 0.5, 'neck/neck-scale-depth-incr': 0.3, 'forehead/forehead-scale-vert-decr': 0.3,
        }),
    # Holt, asleep in the tank: thirties, strong straight features, buzz cut.
    'holt': dict(
        skin='young_caucasian_male', iris='blue', brows='eyebrow002', age=0.18, race={'caucasian': 1.0},
        weight=-0.1, muscle=0.75, tint=(0.94, 0.88, 0.85), hair=(52, 37, 26), hair_cover=0.8,
        stubble=0.38, wrinkles=0.18, brow_color=(48, 34, 24), lids=1.0, scowl=0.1,
        shape={
            'head/head-rectangular': 0.35, 'chin/chin-bones-incr': 0.45, 'chin/chin-width-incr': 0.2,
            'chin/chin-prominent-incr': 0.2, 'cheek/*-cheek-bones-incr': 0.25, 'cheek/*-cheek-volume-decr': 0.2,
            'nose/nose-width1-decr': 0.2, 'nose/nose-scale-depth-incr': 0.15, 'neck/neck-scale-horiz-incr': 0.3,
        }),
}


def targets(look):
    """{target path: weight} for one look: macro shape, detail shape and the neutral stern expression."""
    out = {}

    def add(name, w):
        if w > 1e-3:
            out[name] = out.get(name, 0.0) + w

    ages = (('young', 1 - look['age']), ('old', look['age']))
    w = look['weight']
    weights = (('averageweight', 1 - abs(w)), ('maxweight' if w > 0 else 'minweight', abs(w)))
    muscles = (('averagemuscle', 1 - look['muscle']), ('maxmuscle', look['muscle']))
    for age, aw in ages:
        for race, rw in look['race'].items():
            add(f'macrodetails/{race}-male-{age}', rw * aw)
        for muscle, mw in muscles:
            for weight, ww in weights:
                add(f'macrodetails/universal-male-{age}-{muscle}-{weight}', aw * mw * ww)
    for name, amount in dict(look['shape'], **{'ears/*-ear-scale-decr': 0.4, 'ears/*-ear-wing-decr': 0.25}).items():
        for side in (('l', 'r') if '*' in name else ('',)):
            add(name.replace('*', side), amount)
    for race, rw in look['race'].items():
        unit = f'expression/units/{race}/'
        for side in ('left', 'right'):
            # Closed lids for the sleeper, otherwise a slight narrowing.
            add(unit + f'eye-{side}-{"closure" if look["lids"] >= 0.99 else "slit"}', look['lids'] * rw)
            add(unit + f'eyebrows-{side}-down', look['scowl'] * rw)
        add(unit + 'mouth-compression', 0.15 * rw)
    return out
