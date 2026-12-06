use super::*;
use crate::news;
fn limited(assets: &Assets, value: &str, style: TextStyle, width: f32, lines: usize) -> String {
    if assets.lines(value, style, width) <= lines {
        return value.to_owned();
    }
    let mut text = value.to_owned();
    while !text.is_empty() {
        text.pop();
        let shortened = format!("{}…", text.trim_end());
        if assets.lines(&shortened, style, width) <= lines {
            return shortened;
        }
    }
    "…".into()
}
pub(super) fn detail(
    out: &mut Scene,
    state: &State,
    assets: &Assets,
    item: &crate::news::Headline,
    code: Option<&crate::companion::Session>,
) {
    let r = Rect::new(300., 190., 1320., 700.);
    out.shadow(r, 36., 50., 18., 0.4);
    out.shape(r, 36., c(0x161a30, 1.));
    let width = if code.is_some() { 852. } else { 1208. };
    out.text(
        metadata(item, OffsetDateTime::now_utc().unix_timestamp()),
        Rect::new(r.x + 56., r.y + 48., width, 30.),
        text(22., 400, 0.),
        c(0xffffff, 0.65),
        false,
    );
    let style = text(44., 500, 0.).leading(1.25);
    let title = limited(assets, &item.title, style, width, 3);
    let height = assets.lines(&title, style, width) as f32 * 55.;
    out.text(
        title,
        Rect::new(r.x + 56., r.y + 92., width, height),
        style,
        WHITE,
        false,
    );
    let summary_style = text(24., 400, 0.).leading(1.45);
    out.text(
        limited(assets, &item.summary, summary_style, width, 6),
        Rect::new(r.x + 56., r.y + 114. + height, width, 210.),
        summary_style,
        c(0xffffff, 0.7),
        false,
    );
    out.text(
        state.preferences.language.t("newsCloseHint"),
        Rect::new(r.x + 56., r.y + r.h - 72., width, 28.),
        text(20., 400, 0.),
        c(0xffffff, 0.45),
        false,
    );
    if let Some(code) = code {
        let scale = (300. / (code.qr_size + 8) as f32).floor().max(1.);
        let size = (code.qr_size + 8) as f32 * scale;
        let x = r.x + r.w - 56. - 300. + (300. - size) / 2.;
        let y = r.y + 140.;
        out.shape(Rect::new(x, y, size, size), 0., c(0xffffff, 1.));
        for row in 0..code.qr_size {
            let mut col = 0;
            while col < code.qr_size {
                if !code.qr[(row * code.qr_size + col) as usize] {
                    col += 1;
                    continue;
                }
                let start = col;
                while col < code.qr_size && code.qr[(row * code.qr_size + col) as usize] {
                    col += 1;
                }
                out.shape(
                    Rect::new(
                        x + (start + 4) as f32 * scale,
                        y + (row + 4) as f32 * scale,
                        (col - start) as f32 * scale,
                        scale,
                    ),
                    0.,
                    c(0x000000, 1.),
                );
            }
        }
        out.text(
            state.preferences.language.t("scanArticle"),
            Rect::new(r.x + r.w - 356., y + size + 22., 300., 64.),
            text(20., 400, 0.).leading(1.35),
            c(0xffffff, 0.65),
            true,
        );
    }
    out.control(Target::CloseDialog, r, false);
}

fn metadata(item: &news::Headline, now: i64) -> String {
    [item.source.clone(), news::age(item.published_at, now)]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" · ")
}
pub fn card(out: &mut Scene, state: &State, assets: &Assets, rect: Rect) {
    out.glass(rect, 24.);
    out.border(rect, 24., 1., c(0xffffff, 0.08));
    out.text(
        state.preferences.language.t("googleNews"),
        Rect::new(rect.x + 24., rect.y + 16., rect.w - 220., 32.),
        text(24., 550, -0.02),
        WHITE,
        false,
    );
    let pages = state.news.items.len().div_ceil(2).max(1);
    out.text(
        format!("{} / {}", state.news.page + 1, pages),
        Rect::new(rect.x + rect.w - 200., rect.y + 20., 92., 25.),
        text(18., 450, 0.),
        c(0xffffff, 0.6),
        true,
    );
    for (target, icon, x) in [
        (Target::NewsPrevious, "left", rect.x + rect.w - 102.),
        (Target::NewsNext, "right", rect.x + rect.w - 58.),
    ] {
        let r = Rect::new(x, rect.y + 16., 36., 36.);
        out.icon(assets, icon, r.inset(8.), WHITE);
        out.control(target, r, true);
    }
    if state.news.items.is_empty() {
        out.text(
            state.preferences.language.t(if state.news.failed {
                "newsUnavailable"
            } else {
                "loadingNews"
            }),
            Rect::new(rect.x + 24., rect.y + 110., rect.w - 48., 55.),
            text(24., 450, 0.),
            c(0xffffff, 0.7),
            true,
        );
        out.control(Target::NewsItem(0), rect, true);
        return;
    }
    for (index, item) in state
        .news
        .items
        .iter()
        .enumerate()
        .skip(state.news.page * 2)
        .take(2)
    {
        let r = Rect::new(
            rect.x + 16.,
            rect.y + 60. + (index % 2) as f32 * 102.,
            rect.w - 32.,
            98.,
        );
        if state.focus == Target::NewsItem(index) {
            out.shape(r, 16., c(0xffffff, 0.14));
        } else if index % 2 == 1 {
            out.shape(
                Rect::new(r.x + 8., r.y, r.w - 16., 1.),
                0.,
                c(0xffffff, 0.1),
            );
        }
        out.text(
            metadata(item, OffsetDateTime::now_utc().unix_timestamp()),
            Rect::new(r.x + 12., r.y + 9., r.w - 24., 22.),
            text(16., 450, 0.),
            c(0xffffff, 0.65),
            false,
        );
        let font = text(23., 500, -0.02).leading(1.2);
        out.text(
            limited(assets, &item.title, font, r.w - 24., 2),
            Rect::new(r.x + 12., r.y + 35., r.w - 24., 58.),
            font,
            WHITE,
            false,
        );
        out.control(Target::NewsItem(index), r, true);
    }
}
pub fn settings(out: &mut Scene, state: &State, assets: &Assets) {
    row(
        out,
        state,
        assets,
        Row {
            target: Target::NewsEdition,
            rect: Rect::new(640., 164.8, 1120., 72.),
            title: state.preferences.language.t("newsEdition"),
            icon: Some("globe"),
            value: Some(state.preferences.news_edition.label()),
            description: None,
            selected: false,
            chevron: false,
        },
    );
    out.text(
        state.preferences.language.t("newsEditionHint"),
        Rect::new(664., 260., 1050., 100.),
        text(22., 450, 0.),
        c(0xffffff, 0.6),
        false,
    );
}
