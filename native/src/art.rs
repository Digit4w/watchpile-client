//! As capas montadas. Quem sai da tela solta a imagem na hora, e a imagem é
//! reduzida ao tamanho em que aparece ANTES de ir para a placa de vídeo.
use crate::api::{Client, Entry};
use anyhow::Result;
use gpui_kit::*;
use image::{Frame, imageops::FilterType};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Arc;

/// A mesma fila de quatro do client web.
const LANES: usize = 4;

enum Cover {
    Waiting,
    Ready(Arc<RenderImage>),
    Missing,
}

pub struct Covers {
    client: Client,
    covers: HashMap<u64, Cover>,
    queue: VecDeque<(u64, String)>,
    active: usize,
    /// O tamanho em pixels de tela. `None` guarda a imagem como veio.
    size: Option<(u32, u32)>,
    full: bool,
}

impl Covers {
    pub fn new(client: Client) -> Self {
        Self {
            client,
            covers: HashMap::new(),
            queue: VecDeque::new(),
            active: 0,
            size: None,
            // Só para a medição: isola quanto do ganho vem de reduzir a capa.
            full: std::env::var_os("COVER_FULL_SIZE").is_some(),
        }
    }

    pub fn image(&self, id: u64) -> Option<Arc<RenderImage>> {
        match self.covers.get(&id)? {
            Cover::Ready(image) => Some(image.clone()),
            Cover::Waiting | Cover::Missing => None,
        }
    }

    pub fn ready(&self) -> usize {
        self.covers
            .values()
            .filter(|cover| matches!(cover, Cover::Ready(_)))
            .count()
    }

    /// Passa a segurar exatamente estas capas, neste tamanho.
    pub fn hold(
        &mut self,
        entries: &[Entry],
        size: Size<Pixels>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let scale = window.scale_factor();
        let pixels = |length: Pixels| (f32::from(length) * scale).ceil() as u32;
        let size = (!self.full).then(|| (pixels(size.width), pixels(size.height)));
        let keep: HashSet<u64> = entries.iter().map(|entry| entry.id).collect();
        let resized = self.size != size;
        self.size = size;

        let gone: Vec<u64> = self
            .covers
            .keys()
            .filter(|id| resized || !keep.contains(id))
            .copied()
            .collect();
        for id in gone {
            if let Some(Cover::Ready(image)) = self.covers.remove(&id) {
                cx.drop_image(image, Some(window));
            }
        }
        self.queue.retain(|(id, _)| self.covers.contains_key(id));

        for entry in entries {
            if let Some(path) = &entry.art
                && !self.covers.contains_key(&entry.id)
            {
                self.covers.insert(entry.id, Cover::Waiting);
                self.queue.push_back((entry.id, path.clone()));
            }
        }
        self.pump(cx);
    }

    fn pump(&mut self, cx: &mut Context<Self>) {
        while self.active < LANES {
            let Some((id, path)) = self.queue.pop_front() else {
                return;
            };
            self.active += 1;
            let (client, size) = (self.client.clone(), self.size);
            let work = cx.background_spawn(async move { load(&client, &path, size) });
            cx.spawn(async move |this, cx| {
                let image = work.await;
                this.update(cx, |this, cx| {
                    this.active -= 1;
                    // Saiu da tela, ou mudou de tamanho, enquanto baixava.
                    if this.size == size
                        && let Some(cover) = this.covers.get_mut(&id)
                    {
                        *cover = image.map_or(Cover::Missing, Cover::Ready);
                        cx.notify();
                    }
                    this.pump(cx);
                })
                .ok();
            })
            .detach();
        }
    }
}

fn load(client: &Client, path: &str, size: Option<(u32, u32)>) -> Result<Arc<RenderImage>> {
    let image = image::load_from_memory(&client.art(path)?)?;
    let image = match size {
        Some((width, height)) if image.width() > width && image.height() > height => {
            image.resize_to_fill(width, height, FilterType::CatmullRom)
        }
        _ => image,
    };
    let mut pixels = image.into_rgba8();
    // O GPUI espera BGRA.
    for pixel in pixels.pixels_mut() {
        pixel.0.swap(0, 2);
    }
    Ok(Arc::new(RenderImage::new(vec![Frame::new(pixels)])))
}
