//! Personal C9 hardware wallpaper integration around the original 3.14 Home.
use crate::{
    platform,
    state::{Effect, Overlay, Page, State, Target},
    video_catalog,
};
use std::time::{Duration, Instant};

pub fn activate(state: &mut State, action: usize) -> Vec<Effect> {
    let mut save = false;
    match action {
        0 => {
            state.overlay = Some(Overlay::C9Video);
            state.focus = Target::C9Video(1);
        }
        1 => {
            state.preferences.background = if state.preferences.background == "video" {
                crate::model::DEFAULT_BACKGROUND.into()
            } else {
                "video".into()
            };
            state.previous_background = None;
            save = true;
        }
        2 => {
            if state.preferences.background != "video" {
                state.preferences.background = "video".into();
                save = true;
            }
            state.overlay = None;
            state.video_fullscreen = true;
        }
        3 => {
            if let Some((index, seed)) = video_catalog::next_choice(
                state.preferences.video_index,
                &state.preferences.video_excluded,
                state.preferences.video_shuffle,
                state.preferences.video_shuffle_seed,
            ) {
                state.preferences.video_index = index;
                state.preferences.video_shuffle_seed = seed;
                save = true;
            }
        }
        4 => {
            state.preferences.video_shuffle = !state.preferences.video_shuffle;
            save = true;
        }
        5 => {
            let values = [0, 1, 2, 5, 10, 15, 30];
            let index = values
                .iter()
                .position(|v| *v == state.preferences.screensaver_minutes)
                .unwrap_or(0);
            state.preferences.screensaver_minutes = values[(index + 1) % values.len()];
            save = true;
        }
        6 => {
            state.c9_video_page = state.c9_video_page.saturating_sub(1);
        }
        7 => {
            state.c9_video_page =
                (state.c9_video_page + 1).min(video_catalog::all().len().div_ceil(7) - 1);
        }
        9 => {
            state.overlay = Some(Overlay::C9Screensaver);
            state.focus = Target::C9Video(20);
        }
        20 => {
            state.preferences.screensaver_mode =
                if state.preferences.screensaver_mode == crate::model::ScreensaverMode::Video {
                    crate::model::ScreensaverMode::Art
                } else {
                    crate::model::ScreensaverMode::Video
                };
            save = true;
        }
        21 => {
            state.preferences.art_collection = state.preferences.art_collection.next();
            save = true;
        }
        22 => {
            let values = [30, 60, 120, 300, 600];
            let index = values
                .iter()
                .position(|n| *n == state.preferences.art_interval)
                .unwrap_or(2);
            state.preferences.art_interval = values[(index + 1) % values.len()];
            save = true;
        }
        23 => {
            state.preferences.art_labels = !state.preferences.art_labels;
            save = true;
        }
        24 => {
            state.preferences.art_matte = !state.preferences.art_matte;
            save = true;
        }
        25 => {
            state.screensaver_preview = true;
            state.overlay = None;
        }
        27 => {
            state.art_browser = true;
            state.overlay = None;
        }
        26 => {
            state.overlay = Some(Overlay::C9Video);
            state.focus = Target::C9Video(9);
        }
        8 => {
            state.overlay = None;
            state.focus = if state.page == Page::Settings {
                Target::C9Video(0)
            } else {
                state.first_content()
            };
        }
        index if index >= 100 => {
            save = video_catalog::toggle(&mut state.preferences.video_excluded, index - 100);
        }
        _ => {}
    }
    state.dirty = true;
    if save { vec![Effect::Save] } else { vec![] }
}

pub struct Runtime {
    webos: bool,
    last_input: Instant,
    external: Option<Instant>,
    hidden: bool,
    was_visible: bool,
    resume_after: Instant,
    #[cfg(all(feature = "webos", target_os = "linux", target_arch = "arm"))]
    player: Option<crate::hw_wallpaper::Player>,
}
impl Runtime {
    pub fn new(webos: bool) -> Self {
        Self {
            webos,
            last_input: Instant::now(),
            external: None,
            hidden: false,
            was_visible: false,
            resume_after: Instant::now() + Duration::from_millis(1000),
            #[cfg(all(feature = "webos", target_os = "linux", target_arch = "arm"))]
            player: if webos {
                crate::hw_wallpaper::Player::new()
                    .map_err(|e| eprintln!("C9 video: {e}"))
                    .ok()
            } else {
                None
            },
        }
    }
    pub fn input(&mut self) {
        self.last_input = Instant::now();
    }
    pub fn launched(&mut self, state: &mut State, result: Result<(), String>) {
        if let Err(error) = result {
            self.external = None;
            self.input();
            state.notify(format!("Screensaver could not open: {error}"));
        }
    }
    pub fn tick(&mut self, state: &mut State, platform: &platform::Platform, visible: bool) {
        if visible && !self.was_visible {
            self.input();
        }
        self.was_visible = visible;
        if !visible && self.external.is_some() {
            self.hidden = true;
        }
        if visible && self.hidden {
            self.hidden = false;
            self.external = None;
            self.input();
            platform.send(platform::Request::CloseWallpaper);
            self.resume_after = Instant::now() + Duration::from_millis(1000);
        }
        if self
            .external
            .is_some_and(|at| !self.hidden && at.elapsed() > Duration::from_secs(8))
        {
            self.external = None;
            self.input();
            state.notify("Screensaver did not become visible");
        }
        let idle = state.preferences.screensaver_minutes > 0
            && state.page == Page::Home
            && state.overlay.is_none()
            && !state.recents_open()
            && self.last_input.elapsed()
                >= Duration::from_secs(u64::from(state.preferences.screensaver_minutes) * 60);
        let fullscreen = std::mem::take(&mut state.video_fullscreen);
        let preview = std::mem::take(&mut state.screensaver_preview);
        let browse = std::mem::take(&mut state.art_browser);
        let art = !fullscreen
            && (browse || state.preferences.screensaver_mode == crate::model::ScreensaverMode::Art);
        if visible
            && self.external.is_none()
            && (art || state.preferences.background == "video")
            && (fullscreen || preview || browse || idle)
        {
            if self.webos {
                let params = if art {
                    {
                        let mut params = crate::native_wallpaper::art_params(&state.preferences);
                        params["browse"] = serde_json::Value::Bool(browse);
                        Some(params)
                    }
                } else {
                    crate::native_wallpaper::launch_params(&state.preferences)
                };
                if let Some(params) = params {
                    #[cfg(all(feature = "webos", target_os = "linux", target_arch = "arm"))]
                    if let Some(player) = self.player.as_mut() {
                        player.stop();
                    }
                    state.video_frame_ready = false;
                    state.dirty = true;
                    self.external = Some(Instant::now());
                    platform.send(platform::Request::Wallpaper(params));
                }
            } else {
                self.input();
            }
        }
        #[cfg(all(feature = "webos", target_os = "linux", target_arch = "arm"))]
        if let Some(player) = self.player.as_mut() {
            let wanted = (visible
                && Instant::now() >= self.resume_after
                && self.external.is_none()
                && state.preferences.background == "video")
                .then_some(state.preferences.video_index);
            player.set_eager_next(state.focus == Target::C9Video(3));
            if let Some(next) = player.tick(
                wanted,
                &state.preferences.video_excluded,
                state.preferences.video_shuffle,
                state.preferences.video_shuffle_seed,
            ) {
                if let Some((chosen, seed)) = video_catalog::next_choice(
                    state.preferences.video_index,
                    &state.preferences.video_excluded,
                    state.preferences.video_shuffle,
                    state.preferences.video_shuffle_seed,
                ) && chosen == next
                {
                    state.preferences.video_shuffle_seed = seed;
                }
                state.preferences.video_index = next;
                // The outer loop persists ordinary UI changes; rotation needs no disk I/O per frame.
                state.dirty = true;
            }
            let showing = player.showing();
            if state.video_frame_ready != showing {
                state.video_frame_ready = showing;
                state.dirty = true;
            }
        }
        #[cfg(not(all(feature = "webos", target_os = "linux", target_arch = "arm")))]
        let _ = (platform, self.resume_after);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Preferences;
    #[test]
    fn native_preferences_migrate_video_selection_without_resaving_unknown_secrets() {
        let old = serde_json::json!({"background":"video", "video_index":9,
            "screensaver_minutes":2, "video_shuffle":false, "legacy_token":"private",
            "favorites":["com.beb.plxnative"], "greeting_name":"Test"});
        let mut prefs: Preferences = serde_json::from_value(old).unwrap();
        prefs.sanitize();
        assert_eq!(prefs.background, "video");
        assert_eq!(prefs.video_index, 9);
        assert_eq!(prefs.screensaver_minutes, 2);
        assert!(!prefs.video_shuffle);
        assert!(
            serde_json::to_value(prefs)
                .unwrap()
                .get("legacy_token")
                .is_none()
        );
    }
    #[test]
    fn settings_keep_one_clip_selected_and_request_fullscreen() {
        let mut state = State::new(Preferences::default());
        activate(&mut state, 1);
        assert_eq!(state.preferences.background, "video");
        activate(&mut state, 0);
        assert!(matches!(state.overlay, Some(Overlay::C9Video)));
        activate(&mut state, 2);
        assert!(state.video_fullscreen);
        assert!(state.overlay.is_none());
    }
    #[test]
    fn video_controls_are_reachable_with_the_remote_from_favorites() {
        let mut state = State::new(Preferences {
            background: "video".into(),
            ..Default::default()
        });
        state.set_inventory(crate::model::demo_inventory(), None);
        state.focus = state.first_content();
        state.direction(crate::state::Direction::Up, &[]);
        assert_eq!(state.focus, Target::C9Video(3));
        state.direction(crate::state::Direction::Right, &[]);
        assert_eq!(state.focus, Target::C9Video(2));
        state.activate();
        assert!(state.video_fullscreen);
    }
}
