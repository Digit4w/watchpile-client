//! A API do servidor, só o que `/library` usa. No app de verdade estes tipos
//! sairiam do `openapi.json`, como os do client web.
use anyhow::{Context as _, Result, bail};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::io::Read as _;
use std::sync::{Arc, Mutex};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Watching,
    Completed,
    Planned,
    OnHold,
    Dropped,
}

impl Status {
    /// A ordem do menu (`domain/library-view.ts`), não a do schema.
    pub const ALL: [Self; 5] = [
        Self::Watching,
        Self::Completed,
        Self::Planned,
        Self::OnHold,
        Self::Dropped,
    ];

    fn key(self) -> &'static str {
        match self {
            Self::Watching => "watching",
            Self::Completed => "completed",
            Self::Planned => "planned",
            Self::OnHold => "on-hold",
            Self::Dropped => "dropped",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Watching => "Watching",
            Self::Completed => "Completed",
            Self::Planned => "Planned",
            Self::OnHold => "On hold",
            Self::Dropped => "Dropped",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sort {
    Updated,
    Added,
    Title,
    Rating,
}

impl Sort {
    pub const ALL: [Self; 4] = [Self::Updated, Self::Added, Self::Title, Self::Rating];

    fn key(self) -> &'static str {
        match self {
            Self::Updated => "updated",
            Self::Added => "added",
            Self::Title => "title",
            Self::Rating => "rating",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Updated => "Recently updated",
            Self::Added => "Recently added",
            Self::Title => "Title A–Z",
            Self::Rating => "Rating",
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: u64,
    pub media_type: String,
    pub title: String,
    pub status: Status,
    pub rating: Option<f32>,
    pub progress: i64,
    pub total: Option<i64>,
    pub created_at: String,
    pub art: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaType {
    pub slug: String,
    pub plural: String,
    pub icon: String,
    pub counts_progress: bool,
}

#[derive(Deserialize)]
struct Visibility {
    hidden: Vec<String>,
}

#[derive(Clone, Deserialize)]
pub struct User {
    pub username: String,
}

#[derive(Clone, Default, PartialEq)]
pub struct Filters {
    pub media_type: Option<String>,
    pub status: Option<Status>,
    pub search: String,
}

#[derive(Clone)]
pub struct Client {
    origin: Arc<str>,
    agent: ureq::Agent,
    cookie: Arc<Mutex<Option<String>>>,
}

impl Client {
    pub fn new(origin: &str, cookie: Option<String>) -> Self {
        let config = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .build();
        Self {
            origin: origin.trim_end_matches('/').into(),
            agent: config.into(),
            cookie: Arc::new(Mutex::new(cookie)),
        }
    }

    fn cookie(&self) -> String {
        self.cookie.lock().unwrap().clone().unwrap_or_default()
    }

    fn get<T: DeserializeOwned>(&self, path: &str, query: &[(&str, &str)]) -> Result<T> {
        let mut response = self
            .agent
            .get(format!("{}{path}", self.origin))
            .query_pairs(query.iter().copied())
            .header("cookie", self.cookie())
            .call()?;
        if !response.status().is_success() {
            bail!("{} answered {}", path, response.status());
        }
        Ok(response.body_mut().read_json()?)
    }

    /// `None` é "sem sessão": resposta, e não falha.
    pub fn me(&self) -> Result<Option<User>> {
        let mut response = self
            .agent
            .get(format!("{}/api/auth/me", self.origin))
            .header("cookie", self.cookie())
            .call()?;
        match response.status().as_u16() {
            200 => Ok(Some(response.body_mut().read_json()?)),
            401 => Ok(None),
            status => bail!("/api/auth/me answered {status}"),
        }
    }

    pub fn login(&self, username: &str, password: &str) -> Result<Option<User>> {
        let mut response = self
            .agent
            .post(format!("{}/api/auth/login", self.origin))
            .send_json(serde_json::json!({ "username": username, "password": password }))?;
        if response.status() == 401 {
            return Ok(None);
        }
        if !response.status().is_success() {
            bail!("/api/auth/login answered {}", response.status());
        }
        let session = response
            .headers()
            .get("set-cookie")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.split(';').next())
            .context("The server did not send a session")?;
        *self.cookie.lock().unwrap() = Some(session.to_owned());
        Ok(Some(response.body_mut().read_json()?))
    }

    pub fn entries(&self, filters: &Filters, sort: Sort) -> Result<Vec<Entry>> {
        let mut query = vec![("sort", sort.key())];
        if let Some(media_type) = &filters.media_type {
            query.push(("mediaType", media_type));
        }
        if let Some(status) = filters.status {
            query.push(("status", status.key()));
        }
        if !filters.search.is_empty() {
            query.push(("q", &filters.search));
        }
        self.get("/api/entries", &query)
    }

    /// Todos os tipos, e os que a pessoa escolheu não ver.
    pub fn media_types(&self) -> Result<(Vec<MediaType>, Vec<String>)> {
        let types = self.get("/api/media-types", &[])?;
        let Visibility { hidden } = self.get("/api/preferences/media-types", &[])?;
        Ok((types, hidden))
    }

    pub fn add_progress(&self, id: u64, delta: i64) -> Result<Entry> {
        let mut response = self
            .agent
            .post(format!("{}/api/entries/{id}/progress", self.origin))
            .header("cookie", self.cookie())
            .send_json(serde_json::json!({ "delta": delta }))?;
        if !response.status().is_success() {
            bail!("The progress was not saved ({})", response.status());
        }
        Ok(response.body_mut().read_json()?)
    }

    pub fn art(&self, path: &str) -> Result<Vec<u8>> {
        let mut response = self
            .agent
            .get(format!("{}{path}", self.origin))
            .header("cookie", self.cookie())
            .call()?;
        if !response.status().is_success() {
            bail!("No art ({})", response.status());
        }
        let mut bytes = Vec::new();
        response.body_mut().as_reader().read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}
