//! Hourly forecast is a normal movable, per-instance Weather style.
use super::*;

pub fn render(
    out: &mut Scene,
    state: &State,
    assets: &Assets,
    widget: HomeWidget,
    rect: Rect,
    preview: bool,
) {
    let config = state.preferences.weather_settings(widget);
    let language = state.preferences.language;
    let weather = state.widget_weather(widget);
    let sample = weather::Reading {
        temperature: 14.2,
        code: 2,
        is_day: true,
        hours: std::array::from_fn(|index| {
            Some(weather::HourForecast {
                hour: (21 + index as u8) % 24,
                temperature: 13. - index as f64,
                code: 2,
                is_day: false,
            })
        }),
    };
    let reading = if preview {
        Some(sample)
    } else {
        config
            .location
            .as_ref()
            .and_then(|place| weather.reading(place))
    };
    let scale = (rect.w / 568.).min(rect.h / 280.);
    let map = |x: f32, y: f32, w: f32, h: f32| {
        Rect::new(rect.x + x * scale, rect.y + y * scale, w * scale, h * scale)
    };
    let label = |out: &mut Scene, value: &str, x, y, width, size, opacity, center| {
        let (value, font) = assets.fit_line(
            value,
            text(size * scale, 500, -0.02),
            width * scale,
            14. * scale,
        );
        out.text(
            value,
            map(x, y, width, size * 1.4),
            font,
            c(0xf5f5f5, opacity),
            center,
        );
    };
    out.glass(rect, 24. * scale);
    out.border(rect, 24. * scale, 1., c(0xffffff, 0.08));
    let city = if preview {
        "Vienna"
    } else {
        config
            .location
            .as_ref()
            .map_or(language.t("weather"), |place| place.name.as_str())
    };
    if config.show_location {
        label(out, city, 24., 16., 520., 24., 0.85, false);
    }
    if let Some(reading) = reading {
        label(
            out,
            &weather::format_temperature(reading.temperature, config.unit),
            24.,
            48.,
            355.,
            64.,
            1.,
            false,
        );
        let condition = weather::condition(reading);
        label(
            out,
            language.t(condition.key),
            26.,
            128.,
            365.,
            22.,
            0.8,
            false,
        );
        paint_weather_icon(
            out,
            assets,
            config.visible_icon_style(),
            condition.icon,
            map(416., 48., 112., 112.),
        );
        let strip = map(16., 180., 536., 84.);
        out.shape(strip, 16. * scale, c(0xffffff, 0.08));
        for index in 0..6 {
            let entry = if index == 0 {
                Some((language.t("weatherNow").to_owned(), reading.temperature))
            } else {
                reading.hours[index - 1].map(|hour| {
                    let time = if state.preferences.hour_24 {
                        format!("{:02}:00", hour.hour)
                    } else {
                        format!(
                            "{}{}",
                            if hour.hour % 12 == 0 {
                                12
                            } else {
                                hour.hour % 12
                            },
                            if hour.hour < 12 { "am" } else { "pm" }
                        )
                    };
                    (time, hour.temperature)
                })
            };
            let x = 20. + index as f32 * 88.;
            if let Some((time, temperature)) = entry {
                label(out, &time, x, 190., 88., 18., 0.68, true);
                label(
                    out,
                    &weather::format_temperature(temperature, config.unit),
                    x,
                    220.,
                    88.,
                    23.,
                    1.,
                    true,
                );
            } else {
                label(out, "—", x, 220., 88., 23., 0.45, true);
            }
        }
        if weather.failed && !preview {
            label(
                out,
                language.t("lastReading"),
                26.,
                154.,
                365.,
                16.,
                0.65,
                false,
            );
        }
    } else {
        let message = if config.location.is_none() {
            "setWeatherLocation"
        } else if weather.loading {
            "loadingWeather"
        } else {
            "weatherUnavailable"
        };
        label(out, language.t(message), 24., 100., 520., 28., 0.85, false);
    }
    if !preview && config.location.is_none() {
        let target = if widget == HomeWidget::Weather {
            Target::WeatherConfigure
        } else {
            Target::ConfigureWidget(widget)
        };
        if state.focus == target && !state.pointer {
            out.ring(rect, 24.);
        }
        out.control(target, rect, true);
    }
}
