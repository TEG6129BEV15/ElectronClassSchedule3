import { useCallback, useEffect, useState } from 'react';
import { mergeClasses } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  LocationRegular,
  WeatherCloudyRegular,
  WeatherPartlyCloudyDayRegular,
  WeatherRainShowersDayRegular,
  WeatherSnowflakeRegular,
  WeatherSunnyRegular,
  WeatherThunderstormRegular,
} from '@fluentui/react-icons';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import Select from '../../common/WinSelect.jsx';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';

const { Button, Input, Switch, Textarea } = fluentComponents;

// 天气文案 → Fluent 天气图标（不再使用 emoji）
function WeatherIcon({ text }) {
  const styles = useStyles();
  const label = String(text || '');
  if (/雷/.test(label)) return <WeatherThunderstormRegular className={styles.weatherIcon} />;
  if (/雪|冰|冻/.test(label)) return <WeatherSnowflakeRegular className={styles.weatherIcon} />;
  if (/雨/.test(label)) return <WeatherRainShowersDayRegular className={styles.weatherIcon} />;
  if (/阴|云/.test(label)) return <WeatherCloudyRegular className={styles.weatherIcon} />;
  if (/晴/.test(label)) return <WeatherSunnyRegular className={styles.weatherIcon} />;
  return <WeatherPartlyCloudyDayRegular className={styles.weatherIcon} />;
}

// “天气设置”页（参考 ClassIsland 的天气页）：
// 天气预览 + 位置设置（选择城市 / 坐标定位 / 坐标显示 / 启动自动定位）
// + 外观与高级设置（图标包 / 排除的气象预警 / 不使用 TLS）。
// 城市与坐标保存在 settings.weather；组件与提醒共用这里的城市（组件自身的城市优先）。
export default function WeatherPage({ onStatus }) {
  const styles = useStyles();
  const [settingsData, setSettingsData] = useState(null);
  const [preview, setPreview] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showCoords, setShowCoords] = useState(true);
  const [cityKeyword, setCityKeyword] = useState('');
  const [cityResults, setCityResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [alertsDraft, setAlertsDraft] = useState('');
  const [error, setError] = useState('');

  const loadSettings = useCallback(() => {
    ipcRenderer.invoke('weather-settings-get').then((data) => {
      setSettingsData(data || null);
      setAlertsDraft(Array.isArray(data?.excludedAlerts) ? data.excludedAlerts.join('\n') : '');
      setCityKeyword(data?.city || '');
    }).catch(() => setError('读取天气设置失败'));
  }, []);

  const loadPreview = useCallback(() => {
    setRefreshing(true);
    ipcRenderer.invoke('get-weather', '').then((data) => {
      setPreview(data || null);
      setRefreshing(false);
    }).catch(() => { setRefreshing(false); });
  }, []);

  useEffect(() => { loadSettings(); loadPreview(); }, [loadSettings, loadPreview]);

  const save = (patch, message) => {
    ipcRenderer.invoke('weather-settings-save', patch).then((result) => {
      if (result && result.ok) {
        setSettingsData(result.settings);
        onStatus?.(message || '天气设置已保存并生效');
        loadPreview();
      } else {
        setError('保存失败');
      }
    }).catch(() => setError('保存失败'));
  };

  const searchCity = () => {
    const keyword = cityKeyword.trim();
    if (!keyword) return;
    setSearching(true);
    setError('');
    ipcRenderer.invoke('weather-search-city', keyword).then((result) => {
      setSearching(false);
      if (result && result.error) { setError(result.error); return; }
      setCityResults(Array.isArray(result?.results) ? result.results : []);
      if (!result?.results?.length) setError('没有找到匹配的城市，试试更完整的名称');
    }).catch(() => { setSearching(false); setError('搜索失败'); });
  };

  const pickCity = (place) => {
    setCityResults([]);
    setCityKeyword(place.name);
    save({ city: place.name, city_name: place.name, latitude: place.latitude, longitude: place.longitude }, `已切换到 ${place.name}`);
  };

  const locateNow = () => {
    setError('');
    onStatus?.('正在定位…');
    ipcRenderer.invoke('weather-locate').then((result) => {
      if (!result || !result.ok) { setError((result && result.error) || '定位失败'); return; }
      setCityResults([]);
      loadSettings();
      loadPreview();
      onStatus?.(`定位成功${result.cityName ? '：' + result.cityName : ''}`);
    }).catch(() => setError('定位失败'));
  };

  const useAutoLocate = () => {
    setCityResults([]);
    setCityKeyword('');
    save({ city: '', city_name: '' }, '已改为自动定位（IP 定位）');
  };

  const iconTextOnly = settingsData?.iconPack === 'text';
  const cityLabel = settingsData?.city || settingsData?.cityName || '自动定位（按 IP）';
  const coordsLabel = settingsData && settingsData.latitude !== null && settingsData.longitude !== null
    ? (showCoords ? `${settingsData.latitude.toFixed(3)}, ${settingsData.longitude.toFixed(3)}` : '•••••, •••••')
    : '尚未获取坐标';

  const previewTemp = preview && !preview.error && preview.temp !== null ? `${preview.temp}°C` : '--°C';
  const previewText = preview && !preview.error ? (preview.text || '未知') : '天气不可用';
  const updatedText = preview && preview.updatedAt
    ? `更新于 ${new Date(preview.updatedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })}`
    : '尚未更新';

  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>天气</h1>
        <p className={styles.pageIntro}>
          设置查询天气的位置与获取方式；主界面上的天气信息请在【组件设置】中配置天气组件，
          天气提醒请转到【提醒】页面。
        </p>
      </div>

      <div className={mergeClasses(styles.panel, styles.weatherPreview)}>
        <div className={styles.weatherPreviewMain}>
          <div className={styles.weatherLine}>
            {!iconTextOnly && <WeatherIcon text={preview?.text} />}
            <span className={styles.weatherText}>{previewText}</span>
            <span className={styles.weatherTemp}>{previewTemp}</span>
          </div>
          <div className={styles.weatherCity}>{preview?.city || cityLabel} · {updatedText}{preview?.stale ? '（离线缓存）' : ''}</div>
        </div>
        <div className={styles.weatherMeta}>
          <div className={styles.weatherMetaItem}><span>湿度</span><b className={styles.weatherMetaValue}>{preview?.humidity ?? '--'} %</b></div>
          <div className={styles.weatherMetaItem}><span>空气质量</span><b className={styles.weatherMetaValue}>{preview?.aqi ?? '--'}</b></div>
          <div className={styles.weatherMetaItem}><span>风力</span><b className={styles.weatherMetaValue}>{preview?.wind ?? '--'} km/h</b></div>
        </div>
        <Button
          appearance="subtle"
          icon={<ArrowClockwiseRegular />}
          title="刷新天气"
          aria-label="刷新天气"
          disabled={refreshing}
          onClick={loadPreview}
        />
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>位置设置</h3>
        <div className={mergeClasses(styles.weatherRow, styles.weatherRowFirst)}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>天气位置</strong>
            <span className={styles.weatherRowDesc}>设置用于查询天气的位置信息及获取方式，当前：{cityLabel}</span>
          </div>
          <div className={styles.weatherRowActions}>
            <Input
              className={styles.weatherCityInput}
              aria-label="城市名称"
              placeholder="输入城市名，如：北京 / Shanghai"
              value={cityKeyword}
              onChange={(event) => { setError(''); setCityKeyword(event.target.value); }}
              onKeyDown={(event) => { if (event.key === 'Enter') searchCity(); }}
            />
            <Button size="small" disabled={searching} onClick={searchCity}>选择城市</Button>
            <Button size="small" icon={<LocationRegular />} onClick={locateNow}>坐标定位</Button>
            {settingsData?.city ? (
              <Button size="small" onClick={useAutoLocate}>改为自动定位</Button>
            ) : null}
          </div>
        </div>
        {cityResults.length > 0 && (
          <div className={styles.weatherResults}>
            {cityResults.map((place) => (
              <Button
                key={`${place.name}-${place.latitude}-${place.longitude}`}
                appearance="subtle"
                className={styles.weatherCityOption}
                onClick={() => pickCity(place)}
              >
                <strong>{place.name}</strong>
                <span className={styles.weatherRowDesc}>{[place.admin1, place.country].filter(Boolean).join(' · ')}</span>
              </Button>
            ))}
          </div>
        )}
        <div className={styles.weatherRow}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>位置坐标</strong>
            <span className={styles.weatherRowDesc}>用于获取天气信息的经纬度：{coordsLabel}</span>
          </div>
          <div className={styles.weatherRowActions}>
            <Button size="small" onClick={() => setShowCoords((value) => !value)}>
              {showCoords ? '隐藏坐标' : '显示坐标'}
            </Button>
            <Button
              appearance="subtle"
              icon={<LocationRegular />}
              title="重新定位"
              aria-label="重新定位"
              onClick={locateNow}
            />
          </div>
        </div>
        <div className={styles.weatherRow}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>自动获取位置</strong>
            <span className={styles.weatherRowDesc}>启用后，将在应用每次启动时自动更新位置信息（未指定城市时生效）。</span>
          </div>
          <Switch
            checked={settingsData?.autoLocate !== false}
            aria-label="自动获取位置"
            onChange={(_event, data) => save({ auto_locate: data.checked === true }, data.checked ? '已开启启动自动定位' : '已关闭启动自动定位')}
          />
        </div>
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>外观与高级设置</h3>
        <div className={mergeClasses(styles.weatherRow, styles.weatherRowFirst)}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>天气图标包</strong>
            <span className={styles.weatherRowDesc}>调整显示天气类型时使用的图标外观：Emoji 图标或纯文本。</span>
          </div>
          <div className={styles.weatherRowSelect}>
            <Select
              aria-label="天气图标包"
              value={settingsData?.iconPack === 'text' ? 'text' : 'emoji'}
              onChange={(event) => save({ icon_pack: event.target.value }, event.target.value === 'text' ? '已切换为纯文本' : '已切换为 Emoji 图标')}
            >
              <option value="emoji">Emoji 图标</option>
              <option value="text">纯文本</option>
            </Select>
          </div>
        </div>
        <div className={mergeClasses(styles.weatherRow, styles.weatherRowStack)}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>排除的气象预警</strong>
            <span className={styles.weatherRowDesc}>包含以下字符串的天气将不会发出“极端天气预警”，一行一个排除项。</span>
          </div>
          <Textarea
            className={styles.weatherExcludeInput}
            resize="vertical"
            aria-label="排除的气象预警"
            placeholder={'例如：\n小雨\n雾'}
            value={alertsDraft}
            onChange={(event) => setAlertsDraft(event.target.value)}
            onBlur={() => save({
              excluded_alerts: alertsDraft.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
            }, '排除的气象预警已保存')}
          />
        </div>
        <div className={styles.weatherRow}>
          <div className={styles.weatherRowText}>
            <strong className={styles.weatherRowName}>不使用 TLS 协议获取天气</strong>
            <span className={styles.weatherRowDesc}>不建议启用。启用后，应用将通过不安全的 HTTP 协议获取定位信息（仅作为无法访问 HTTPS 时的兜底）。</span>
          </div>
          <Switch
            checked={settingsData?.allowInsecureHttp === true}
            aria-label="不使用 TLS 协议获取天气"
            onChange={(_event, data) => save({ allow_insecure_http: data.checked === true }, data.checked ? '已允许明文 HTTP 兜底' : '已恢复仅使用 TLS')}
          />
        </div>
      </div>

      <div className={styles.errorText} aria-live="polite">{error}</div>
      <p className={styles.fieldHelp}>
        天气提醒设置见【提醒】页；主界面显示见【组件设置】。
      </p>
    </>
  );
}
