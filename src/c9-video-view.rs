use super::*;
fn button(out: &mut Scene, state: &State, action: usize, label: &str, rect: Rect) {
    let target = Target::C9Video(action);
    let focused = state.focus == target;
    out.draw.push(Draw::Glass(
        rect,
        20.,
        c(if focused { 0xe5ebf0 } else { 0x202020 }, 0.96),
    ));
    out.text(
        label,
        rect.inset(14.),
        text(20., 550, 0.),
        if focused { c(0x171c20, 1.) } else { WHITE },
        false,
    );
    out.control(target, rect, false);
}
pub fn settings_control(out: &mut Scene, state: &State, assets: &Assets) {
    row(
        out,
        state,
        assets,
        Row {
            target: Target::C9Video(0),
            rect: Rect::new(640., 252.8, 1120., 64.),
            title: "Video & screensaver",
            icon: Some("settings"),
            value: None,
            description: None,
            selected: false,
            chevron: true,
        },
    );
}
pub fn home_controls(out: &mut Scene, state: &State, _assets: &Assets) {
    if state.preferences.background != "video" {
        return;
    }
    out.draw.push(Draw::Clip(None));
    button(out, state, 3, "Next video", Rect::new(84., 132., 200., 56.));
    button(
        out,
        state,
        2,
        "Full screen",
        Rect::new(300., 132., 200., 56.),
    );
}
pub fn menu(out: &mut Scene, state: &State, _assets: &Assets) {
    out.draw.push(Draw::Clip(None));
    out.controls.clear();
    let panel = Rect::new(400., 108., 1120., 872.);
    out.shape(Rect::new(0., 0., 1920., 1080.), 0., c(0x080b12, 0.75));
    out.modal_surface(panel, 28.);
    out.modal = Some(panel);
    out.text(
        "Video wallpapers & screensaver",
        Rect::new(438., 140., 900., 48.),
        text(32., 650, 0.),
        WHITE,
        false,
    );
    let mode = if state.preferences.background == "video" {
        "Video: On"
    } else {
        "Video: Off"
    };
    let shuffle = if state.preferences.video_shuffle {
        "Shuffle: On"
    } else {
        "Shuffle: Off"
    };
    for (n, (action, label)) in [
        (1, mode),
        (4, shuffle),
        (9, "Screensaver settings"),
        (2, "Full screen"),
    ]
    .into_iter()
    .enumerate()
    {
        button(
            out,
            state,
            action,
            label,
            Rect::new(438. + n as f32 * 264., 210., 248., 62.),
        );
    }
    let start = state.c9_video_page * 7;
    for (row, (index, clip)) in crate::video_catalog::all()
        .iter()
        .enumerate()
        .skip(start)
        .take(7)
        .enumerate()
    {
        let selected = !state.preferences.video_excluded.contains(&clip.id);
        let supported = clip.source != "Amazon";
        let mark = if !supported {
            "Unavailable on C9"
        } else if selected {
            "Selected"
        } else {
            "Off"
        };
        let title = format!("{}  ·  {}", clip.name, mark);
        if supported {
            button(
                out,
                state,
                100 + index,
                &title,
                Rect::new(438., 292. + row as f32 * 76., 1044., 64.),
            );
        } else {
            out.text(
                title,
                Rect::new(452., 306. + row as f32 * 76., 1008., 40.),
                text(20., 450, 0.),
                c(0xffffff, 0.45),
                false,
            );
        }
    }
    button(
        out,
        state,
        6,
        "Previous page",
        Rect::new(438., 852., 284., 64.),
    );
    button(out, state, 7, "Next page", Rect::new(742., 852., 284., 64.));
    button(out, state, 8, "Close", Rect::new(1046., 852., 436., 64.));
}

pub fn screensaver(out: &mut Scene, state: &State, _assets: &Assets) {
    out.draw.push(Draw::Clip(None));
    out.controls.clear();
    let panel = Rect::new(400., 108., 1120., 872.);
    out.shape(Rect::new(0., 0., 1920., 1080.), 0., c(0x080b12, 0.75));
    out.modal_surface(panel, 28.);
    out.modal = Some(panel);
    out.text(
        "Screensaver",
        Rect::new(438., 140., 1000., 48.),
        text(32., 650, 0.),
        WHITE,
        false,
    );
    let p = &state.preferences;
    let rows = [
        (
            20,
            format!(
                "Mode: {}",
                if p.screensaver_mode == crate::model::ScreensaverMode::Art {
                    "Art gallery"
                } else {
                    "Video"
                }
            ),
        ),
        (21, format!("Art collection: {}", p.art_collection.label())),
        (
            5,
            if p.screensaver_minutes == 0 {
                "Idle timer: Off".into()
            } else {
                format!("Idle timer: {} min", p.screensaver_minutes)
            },
        ),
        (
            22,
            format!("Change artwork: every {} seconds", p.art_interval),
        ),
        (
            23,
            format!(
                "Artwork labels & explanation: {}",
                if p.art_labels { "18 seconds" } else { "Off" }
            ),
        ),
        (
            24,
            format!(
                "Automatic matte: {}",
                if p.art_matte { "On" } else { "Off" }
            ),
        ),
        (27, "Browse art: artists, collections, tags & colors".into()),
        (25, "Preview screensaver".into()),
        (26, "Back".into()),
    ];
    for (index, (action, label)) in rows.into_iter().enumerate() {
        button(
            out,
            state,
            action,
            &label,
            Rect::new(438., 210. + index as f32 * 84., 1044., 64.),
        );
    }
}
