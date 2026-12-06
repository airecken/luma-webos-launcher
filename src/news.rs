//! Google News RSS: bounded requests on a worker, with edition-scoped cache.
use serde::{Deserialize, Serialize};
use std::{io::Read, sync::mpsc, thread, time::Duration};
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Edition {
    #[default]
    #[serde(rename = "US")]
    Us,
    #[serde(rename = "GB")]
    Gb,
    #[serde(rename = "CA")]
    Ca,
    #[serde(rename = "AU")]
    Au,
    #[serde(rename = "DE")]
    De,
    #[serde(rename = "FR")]
    Fr,
    #[serde(rename = "ES")]
    Es,
    #[serde(rename = "IT")]
    It,
    #[serde(rename = "IN")]
    In,
    #[serde(rename = "JP")]
    Jp,
}
impl Edition {
    const ALL: [Self; 10] = [
        Self::Us,
        Self::Gb,
        Self::Ca,
        Self::Au,
        Self::De,
        Self::Fr,
        Self::Es,
        Self::It,
        Self::In,
        Self::Jp,
    ];
    pub fn next(self) -> Self {
        Self::ALL[(Self::ALL.iter().position(|item| *item == self).unwrap() + 1) % Self::ALL.len()]
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Us => "United States · English",
            Self::Gb => "United Kingdom · English",
            Self::Ca => "Canada · English",
            Self::Au => "Australia · English",
            Self::De => "Deutschland · Deutsch",
            Self::Fr => "France · Français",
            Self::Es => "España · Español",
            Self::It => "Italia · Italiano",
            Self::In => "India · English",
            Self::Jp => "日本 · 日本語",
        }
    }
    fn query(self) -> (&'static str, &'static str, &'static str) {
        match self {
            Self::Us => ("en-US", "US", "US:en"),
            Self::Gb => ("en-GB", "GB", "GB:en"),
            Self::Ca => ("en-CA", "CA", "CA:en"),
            Self::Au => ("en-AU", "AU", "AU:en"),
            Self::De => ("de", "DE", "DE:de"),
            Self::Fr => ("fr", "FR", "FR:fr"),
            Self::Es => ("es", "ES", "ES:es"),
            Self::It => ("it", "IT", "IT:it"),
            Self::In => ("en-IN", "IN", "IN:en"),
            Self::Jp => ("ja", "JP", "JP:ja"),
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Headline {
    pub title: String,
    pub source: String,
    pub summary: String,
    pub link: String,
    pub published_at: Option<i64>,
}

fn clean(text: &str, limit: usize) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| !c.is_control())
        .take(limit)
        .collect()
}
fn plain_summary(html: &str) -> String {
    let mut text = String::new();
    let mut tag = false;
    let mut quote = None;
    for c in html.chars().take(32_768) {
        if tag {
            if quote == Some(c) {
                quote = None;
            } else if quote.is_none() && (c == '\'' || c == '"') {
                quote = Some(c);
            } else if quote.is_none() && c == '>' {
                tag = false;
                text.push(' ');
            }
        } else if c == '<' {
            tag = true;
        } else {
            text.push(c);
        }
    }
    for (entity, value) in [
        ("&nbsp;", " "),
        ("&quot;", "\""),
        ("&#39;", "'"),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&amp;", "&"),
    ] {
        text = text.replace(entity, value);
    }
    clean(&text, 1200)
}
pub fn age(published_at: Option<i64>, now: i64) -> String {
    let Some(at) = published_at else {
        return String::new();
    };
    let seconds = (now - at).max(0);
    if seconds < 3600 {
        format!("{} min ago", (seconds / 60).max(1))
    } else if seconds < 86400 {
        format!("{} h ago", seconds / 3600)
    } else {
        format!("{} d ago", seconds / 86400)
    }
}
pub fn article_qr(link: &str) -> Option<Box<crate::companion::Session>> {
    if link.is_empty() {
        return None;
    }
    let code = qrcodegen::QrCode::encode_text(link, qrcodegen::QrCodeEcc::Medium).ok()?;
    let size = code.size();
    Some(Box::new(crate::companion::Session {
        url: link.to_owned(),
        qr_size: size,
        qr: (0..size)
            .flat_map(|y| (0..size).map(move |x| (x, y)))
            .map(|(x, y)| code.get_module(x, y))
            .collect(),
    }))
}

fn parse_news(xml: &str) -> Result<Vec<Headline>, String> {
    let document = roxmltree::Document::parse_with_options(
        xml,
        roxmltree::ParsingOptions {
            nodes_limit: 20_000,
            ..Default::default()
        },
    )
    .map_err(|_| "Unreadable news feed")?;
    let mut result = Vec::new();
    for item in document
        .descendants()
        .filter(|node| node.has_tag_name("item"))
        .take(100)
    {
        let field = |name| {
            item.children()
                .find(|node| node.has_tag_name(name))
                .and_then(|node| node.text())
                .unwrap_or("")
        };
        let title = clean(field("title"), 240);
        let source = clean(field("source"), 80);
        // Google titles repeat the outlet as a suffix; render it on a separate line.
        let title = title
            .strip_suffix(&format!(" - {source}"))
            .unwrap_or(&title)
            .to_owned();
        if !title.is_empty() && !result.iter().any(|old: &Headline| old.title == title) {
            let link = field("link");
            let link = if link.len() <= 4096
                && link.parse::<ureq::http::Uri>().ok().is_some_and(|uri| {
                    uri.scheme_str() == Some("https") && uri.authority().is_some()
                }) {
                link.to_owned()
            } else {
                String::new()
            };
            let published_at = time::OffsetDateTime::parse(
                field("pubDate"),
                &time::format_description::well_known::Rfc2822,
            )
            .ok()
            .map(|date| date.unix_timestamp());
            result.push(Headline {
                title,
                source,
                link,
                published_at,
                summary: plain_summary(field("description")),
            });
        }
    }
    if result.is_empty() {
        return Err("The news feed has no headlines".into());
    }
    Ok(result)
}
fn fresh_news(mut items: Vec<Headline>, now: i64) -> Result<Vec<Headline>, String> {
    items.retain(|item| {
        item.published_at
            .is_none_or(|at| now - at <= 48 * 3600 && at - now <= 3600)
    });
    items.sort_by_key(|item| std::cmp::Reverse(item.published_at.unwrap_or(0)));
    items.truncate(50);
    if items.is_empty() {
        return Err("No fresh headlines".into());
    }
    Ok(items)
}

#[derive(Default)]
pub struct News {
    pub items: Vec<Headline>,
    pub page: usize,
    pub failed: bool,
    edition: Option<Edition>,
    pending: Option<u64>,
    serial: u64,
    retry_at: i64,
    fetched_at: i64,
    deadline: i64,
}
impl News {
    pub fn next(&mut self) {
        self.page = (self.page + 1) % self.items.len().div_ceil(2).max(1);
    }
    pub fn previous(&mut self) {
        self.page = self.page.saturating_sub(1);
    }
}
#[derive(Serialize, Deserialize)]
struct Cache {
    edition: Edition,
    at: i64,
    items: Vec<Headline>,
}
pub fn load_cache(path: &std::path::Path, edition: Edition, now: i64) -> News {
    let mut state = News::default();
    if let Some(cache) = std::fs::File::open(path)
        .ok()
        .and_then(|file| serde_json::from_reader::<_, Cache>(file.take(1024 * 1024)).ok())
        .filter(|cache| cache.edition == edition && (0..=6 * 3600).contains(&(now - cache.at)))
        && let Ok(items) = fresh_news(cache.items, now)
    {
        state.items = items;
        state.edition = Some(edition);
        state.fetched_at = cache.at;
        state.retry_at = cache.at + 900;
    }
    state
}
pub struct Service {
    jobs: mpsc::SyncSender<(u64, Edition)>,
    replies: mpsc::Receiver<(u64, Edition, Result<Vec<Headline>, String>)>,
    enabled: bool,
}
impl Service {
    pub fn new(
        test_server: Option<&str>,
        enabled: bool,
        cache_path: std::path::PathBuf,
    ) -> Result<Self, String> {
        let endpoint = if let Some(server) = test_server {
            let address: std::net::SocketAddr = server
                .trim_end_matches('/')
                .strip_prefix("http://")
                .ok_or("News mock must use HTTP loopback")?
                .parse()
                .map_err(|_| "Invalid news mock")?;
            if !address.ip().is_loopback() || address.port() == 0 {
                return Err("News mock must use loopback".into());
            }
            format!("http://{address}/news")
        } else {
            "https://news.google.com/rss".into()
        };
        let (jobs, receiver) = mpsc::sync_channel::<(u64, Edition)>(1);
        let (sender, replies) = mpsc::channel();
        let agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(8)))
            .max_redirects(0)
            .proxy(None)
            .build()
            .new_agent();
        thread::spawn(move || {
            while let Ok((id, edition)) = receiver.recv() {
                let result = (|| {
                    let (hl, gl, ceid) = edition.query();
                    let mut response = agent
                        .get(&endpoint)
                        .query("hl", hl)
                        .query("gl", gl)
                        .query("ceid", ceid)
                        .header("User-Agent", "LumaNativeNews")
                        .call()
                        .map_err(|_| "News unavailable".to_owned())?;
                    let mut bytes = Vec::new();
                    response
                        .body_mut()
                        .as_reader()
                        .take(1024 * 1024 + 1)
                        .read_to_end(&mut bytes)
                        .map_err(|_| "Unreadable news".to_owned())?;
                    if bytes.len() > 1024 * 1024 {
                        return Err("News response too large".into());
                    }
                    let xml = std::str::from_utf8(&bytes)
                        .map_err(|_| "Invalid news encoding".to_owned())?;
                    fresh_news(
                        parse_news(xml)?,
                        time::OffsetDateTime::now_utc().unix_timestamp(),
                    )
                })();
                if let Ok(ref items) = result {
                    let cache = Cache {
                        edition,
                        at: time::OffsetDateTime::now_utc().unix_timestamp(),
                        items: items.clone(),
                    };
                    if let Ok(bytes) = serde_json::to_vec(&cache) {
                        let temp = cache_path.with_extension("news.tmp");
                        if std::fs::write(&temp, bytes).is_ok() {
                            let _ = std::fs::rename(temp, &cache_path);
                        }
                    }
                }
                if sender.send((id, edition, result)).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            jobs,
            replies,
            enabled,
        })
    }
    pub fn tick(
        &self,
        state: &mut News,
        preferences: &crate::model::Preferences,
        visible: bool,
        rotate: bool,
        now: i64,
    ) -> bool {
        let edition = preferences.show_news.then_some(preferences.news_edition);
        let mut changed = false;
        if state.edition != edition {
            state.edition = edition;
            state.items.clear();
            state.page = 0;
            state.pending = None;
            state.retry_at = 0;
            state.failed = false;
            changed = true;
        }
        while let Ok((id, edition, result)) = self.replies.try_recv() {
            if state.pending != Some(id) || state.edition != Some(edition) {
                continue;
            }
            state.pending = None;
            state.failed = result.is_err();
            if let Ok(items) = result {
                state.items = items;
                state.fetched_at = now;
                state.page = state
                    .page
                    .min(state.items.len().div_ceil(2).saturating_sub(1));
            }
            state.retry_at = now + if state.failed { 300 } else { 900 };
            changed = true;
        }
        if !state.items.is_empty() && now - state.fetched_at > 6 * 3600 {
            state.items.clear();
            state.page = 0;
            changed = true;
        }
        if visible
            && self.enabled
            && state.pending.is_none()
            && now >= state.retry_at
            && let Some(edition) = edition
        {
            state.serial += 1;
            if self.jobs.try_send((state.serial, edition)).is_ok() {
                state.pending = Some(state.serial);
            }
        }
        if visible && rotate && preferences.show_news && state.items.len() > 2 {
            if state.deadline == 0 {
                state.deadline = now + 20;
            }
            if now >= state.deadline {
                state.next();
                state.deadline = now + 20;
                changed = true;
            }
        } else {
            state.deadline = 0;
        }
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const XML: &str = r#"<rss><channel><item><title>A headline - Outlet</title><source>Outlet</source><description>&lt;p&gt;A short &amp;amp; useful explanation.&lt;/p&gt;</description><link>https://example.com/article</link><pubDate>Sun, 06 Dec 2026 08:00:00 +0000</pubDate></item><item><title>A headline - Outlet</title><source>Outlet</source></item><item><title>Other</title><link>javascript:bad</link></item></channel></rss>"#;
    #[test]
    fn rss_sanitizes_deduplicates_and_rejects_unusable_feeds() {
        let items = parse_news(XML).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].title, "A headline");
        assert_eq!(items[0].summary, "A short & useful explanation.");
        assert!(items[1].link.is_empty());
        assert!(parse_news("broken").is_err());
        assert!(
            fresh_news(items.clone(), items[0].published_at.unwrap() + 49 * 3600)
                .unwrap()
                .iter()
                .all(|item| item.title != "A headline")
        );
        assert!(article_qr(&items[0].link).is_some());
    }
    #[test]
    fn cached_headlines_are_scoped_to_edition_and_age() {
        let path = std::env::temp_dir().join(format!("luma-news-{}.json", std::process::id()));
        let items = parse_news(XML).unwrap();
        let now = items[0].published_at.unwrap() + 60;
        std::fs::write(
            &path,
            serde_json::to_vec(&Cache {
                edition: Edition::Us,
                at: now,
                items,
            })
            .unwrap(),
        )
        .unwrap();
        assert_eq!(load_cache(&path, Edition::Us, now).items.len(), 2);
        assert!(load_cache(&path, Edition::Gb, now).items.is_empty());
        assert!(
            load_cache(&path, Edition::Us, now + 6 * 3600 + 1)
                .items
                .is_empty()
        );
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn late_responses_cannot_repopulate_removed_or_changed_widgets() {
        let (jobs, _) = mpsc::sync_channel(1);
        let (sender, replies) = mpsc::channel();
        let service = Service {
            jobs,
            replies,
            enabled: false,
        };
        let mut state = News {
            edition: Some(Edition::Us),
            pending: Some(1),
            ..Default::default()
        };
        sender
            .send((1, Edition::Us, Ok(parse_news(XML).unwrap())))
            .unwrap();
        let mut prefs = crate::model::Preferences::default();
        service.tick(&mut state, &prefs, true, true, 1000);
        assert!(state.items.is_empty());
        prefs.show_news = true;
        prefs.news_edition = Edition::Gb;
        state.edition = Some(Edition::Us);
        state.pending = Some(2);
        sender
            .send((2, Edition::Us, Ok(parse_news(XML).unwrap())))
            .unwrap();
        service.tick(&mut state, &prefs, true, true, 1000);
        assert!(state.items.is_empty());
    }
    #[test]
    fn mock_service_fetches_and_persists_on_worker_with_loopback_only_overrides() {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let worker = std::thread::spawn(move || {
            use std::io::Write;
            let (mut socket, _) = listener.accept().unwrap();
            let mut buffer = [0; 4096];
            let n = socket.read(&mut buffer).unwrap();
            let request = String::from_utf8_lossy(&buffer[..n]);
            assert!(request.contains("hl=en-US") && request.contains("ceid=US%3Aen"));
            let body = XML;
            write!(
                socket,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            )
            .unwrap();
        });
        let dir = std::env::temp_dir().join(format!("luma-news-worker-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("news.json");
        let service = Service::new(Some(&format!("http://{address}")), true, path.clone()).unwrap();
        let prefs = crate::model::Preferences {
            show_news: true,
            ..Default::default()
        };
        let mut state = News::default();
        let now = time::OffsetDateTime::now_utc().unix_timestamp();
        for _ in 0..100 {
            service.tick(&mut state, &prefs, true, false, now);
            if !state.items.is_empty() {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        assert!(!state.items.is_empty());
        worker.join().unwrap();
        assert!(path.exists());
        std::fs::remove_dir_all(dir).unwrap();
        for endpoint in [
            "https://example.com",
            "http://192.168.1.1:80",
            "http://127.0.0.1:0",
        ] {
            assert!(Service::new(Some(endpoint), true, std::path::PathBuf::new()).is_err());
        }
    }
}
