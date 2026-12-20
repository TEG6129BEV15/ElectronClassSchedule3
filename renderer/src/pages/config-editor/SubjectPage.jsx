import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { useStyles } from './styles.js';

const { Button, Input } = fluentComponents;

// 科目名称页：rows 为 [{ key, value }]，保存时在 App 中收敛为对象
export default function SubjectPage({ rows, onChange }) {
  const styles = useStyles();

  const updateRow = (index, patch) => {
    const next = rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    onChange(next);
  };

  const removeRow = (index) => {
    onChange(rows.filter((_, i) => i !== index));
  };

  const addRow = () => {
    onChange([...rows, { key: '', value: '' }]);
  };

  return (
    <>
      <div className={styles.panel}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={mergeClasses(styles.headCell, styles.colShort)}>简称</th>
              <th className={mergeClasses(styles.headCell, styles.colFull)}>全称</th>
              <th className={mergeClasses(styles.headCell, styles.colActions)}>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className={mergeClasses(styles.cell, styles.empty)}>暂无科目配置</td>
              </tr>
            )}
            {rows.map((row, index) => (
              <tr key={index}>
                <td className={styles.cell}>
                  <Input
                    className={styles.cellInput}
                    value={row.key}
                    placeholder="例如：自@语"
                    onChange={(event) => updateRow(index, { key: event.target.value })}
                  />
                </td>
                <td className={styles.cell}>
                  <Input
                    className={styles.cellInput}
                    value={row.value}
                    placeholder="例如：语文周测"
                    onChange={(event) => updateRow(index, { value: event.target.value })}
                  />
                </td>
                <td className={styles.cell}>
                  <Button
                    className={styles.dangerButton}
                    icon={<DeleteRegular />}
                    onClick={() => removeRow(index)}
                  >
                    删除
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={styles.rowActions}>
          <Button icon={<AddRegular />} onClick={addRow}>新增科目</Button>
        </div>
      </div>
    </>
  );
}
