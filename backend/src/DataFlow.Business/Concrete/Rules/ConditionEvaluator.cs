using System.Text.RegularExpressions;
using DataFlow.Business.Common;
using DataFlow.Business.Dtos.Rules;

namespace DataFlow.Business.Concrete.Rules;

/// <summary>
/// Bir satırın, kullanıcı tarafından arayüzden kurgulanan koşul ağacını sağlayıp
/// sağlamadığını değerlendirir. AND/OR ve iç içe gruplar desteklenir.
/// </summary>
public static class ConditionEvaluator
{
    private static readonly TimeSpan RegexTimeout = TimeSpan.FromMilliseconds(200);

    /// <summary>Koşul yoksa satır otomatik olarak eşleşmiş sayılır (kural tüm satırlara uygulanır).</summary>
    public static bool Matches(Dictionary<string, object?> row, ConditionGroupDto? group)
    {
        if (group is null) return true;
        if (group.Conditions.Count == 0 && group.Groups.Count == 0) return true;

        var children = OrderedChildren(group);

        // Bağlaçlar öğeler ARASINDA ayrı ayrı seçilebildiği için düz bir liste
        // değil, öncelikli bir ifade değerlendirilir: AND, OR'dan önce bağlar.
        //   a OR b AND c OR d   =>   a OR (b AND c) OR d
        // "andRun" o an içinde bulunulan AND zincirinin sonucunu, "orTotal" ise
        // kapanmış zincirlerin OR toplamını tutar.
        var orTotal = false;
        var andRun = Evaluate(row, children[0]);

        for (var i = 1; i < children.Count; i++)
        {
            var value = Evaluate(row, children[i]);

            // Bağlaç taşımayan eski kayıtlarda grubun kendi mantığı geçerlidir.
            if (IsOr(children[i].Connector ?? group.Logic))
            {
                orTotal |= andRun;   // zincir kapandı
                andRun = value;      // yeni zincir başlıyor
            }
            else
            {
                andRun &= value;
            }
        }

        return orTotal || andRun;
    }

    /// <summary>Bir grubun çocuğu: ya tekil koşul ya da alt grup.</summary>
    private readonly record struct Child(
        int Order,
        string? Connector,
        ConditionDto? Condition,
        ConditionGroupDto? Group);

    /// <summary>
    /// Koşullar ve alt gruplar backend'de ayrı listelerde durur; değerlendirme ise
    /// kullanıcının gördüğü tek sıra üzerinden yapılmalıdır.
    /// </summary>
    private static List<Child> OrderedChildren(ConditionGroupDto group)
    {
        var children = new List<Child>(group.Conditions.Count + group.Groups.Count);

        foreach (var condition in group.Conditions)
            children.Add(new Child(condition.Order, condition.Connector, condition, null));

        foreach (var nested in group.Groups)
            children.Add(new Child(nested.Order, nested.Connector, null, nested));

        // OrderBy kararlıdır: sıra bilgisi taşımayan eski kayıtlarda koşullar
        // gruplardan önce kalmaya devam eder, davranış değişmez.
        return children.OrderBy(c => c.Order).ToList();
    }

    private static bool Evaluate(Dictionary<string, object?> row, Child child)
        => child.Condition is not null
            ? Evaluate(row, child.Condition)
            : Matches(row, child.Group);

    private static bool IsOr(string? logic)
        => string.Equals(logic, "OR", StringComparison.OrdinalIgnoreCase);

    private static bool Evaluate(Dictionary<string, object?> row, ConditionDto condition)
    {
        // Kolon adı büyük/küçük harf duyarsız aranır — bozuk başlıklara tolerans.
        var key = row.Keys.FirstOrDefault(k =>
            string.Equals(k, condition.Column, StringComparison.OrdinalIgnoreCase));

        var cell = key is null ? null : ValueHelper.Normalize(row[key]);
        var target = condition.Value;

        switch (condition.Operator)
        {
            case ConditionOperators.IsNull:
                return ValueHelper.IsNullish(cell);
            case ConditionOperators.IsNotNull:
                return !ValueHelper.IsNullish(cell);
            case ConditionOperators.IsEmpty:
                return string.IsNullOrWhiteSpace(ValueHelper.AsString(cell));
            case ConditionOperators.IsNotEmpty:
                return !string.IsNullOrWhiteSpace(ValueHelper.AsString(cell));
            case ConditionOperators.IsNumeric:
                return ValueHelper.TryAsNumber(cell, out _);
            case ConditionOperators.IsNotNumeric:
                return !ValueHelper.TryAsNumber(cell, out _);
        }

        // Buradan sonraki operatörler bir karşılaştırma değeri gerektirir.
        if (target is null) return false;

        // Metin operatörlerinde baştaki/sondaki boşluk yok sayılır; kullanıcı
        // " Ankara" ile "Ankara" arasındaki farkı düşünmek zorunda kalmamalı.
        var cellText = ValueHelper.AsString(cell)?.Trim() ?? string.Empty;
        var comparison = condition.CaseSensitive
            ? StringComparison.Ordinal
            : StringComparison.OrdinalIgnoreCase;

        return condition.Operator switch
        {
            ConditionOperators.Equal =>
                ValueHelper.Compare(cell, target, condition.CaseSensitive) == 0,

            ConditionOperators.NotEqual =>
                ValueHelper.Compare(cell, target, condition.CaseSensitive) != 0,

            // Sıralama karşılaştırmaları: boş hücre asla eşleşmez ve eşik sayısal/
            // tarihselse çevrilemeyen hücre de eşleşmez (bkz. TryCompareOrdered).
            ConditionOperators.GreaterThan =>
                Ordered(cell, target, condition.CaseSensitive, r => r > 0),

            ConditionOperators.GreaterOrEqual =>
                Ordered(cell, target, condition.CaseSensitive, r => r >= 0),

            ConditionOperators.LessThan =>
                Ordered(cell, target, condition.CaseSensitive, r => r < 0),

            ConditionOperators.LessOrEqual =>
                Ordered(cell, target, condition.CaseSensitive, r => r <= 0),

            ConditionOperators.Between =>
                condition.Value2 is not null
                && Ordered(cell, target, condition.CaseSensitive, r => r >= 0)
                && Ordered(cell, condition.Value2, condition.CaseSensitive, r => r <= 0),

            ConditionOperators.Contains => cellText.Contains(target, comparison),
            ConditionOperators.NotContains => !cellText.Contains(target, comparison),
            ConditionOperators.StartsWith => cellText.StartsWith(target, comparison),
            ConditionOperators.EndsWith => cellText.EndsWith(target, comparison),

            ConditionOperators.In => SplitList(target).Any(x => x.Equals(cellText, comparison)),
            ConditionOperators.NotIn => !SplitList(target).Any(x => x.Equals(cellText, comparison)),

            ConditionOperators.Regex => SafeRegex(cellText, target, condition.CaseSensitive),

            _ => false
        };
    }

    /// <summary>Sıralama operatörlerinin ortak koruması: boş değil + karşılaştırılabilir.</summary>
    private static bool Ordered(
        object? cell, string? target, bool caseSensitive, Func<int, bool> matches)
        => !ValueHelper.IsNullish(cell)
           && ValueHelper.TryCompareOrdered(cell, target, caseSensitive, out var result)
           && matches(result);

    private static IEnumerable<string> SplitList(string raw)
        => raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static bool SafeRegex(string input, string pattern, bool caseSensitive)
    {
        try
        {
            var options = caseSensitive ? RegexOptions.None : RegexOptions.IgnoreCase;
            return Regex.IsMatch(input, pattern, options, RegexTimeout);
        }
        catch (ArgumentException)      // geçersiz desen
        {
            return false;
        }
        catch (RegexMatchTimeoutException)  // katastrofik geri izleme koruması
        {
            return false;
        }
    }
}
