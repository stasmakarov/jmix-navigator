import { describe, expect, it } from 'vitest';

import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

const MODULE = 'module:core';

describe('extractJavaFileFacts — entities', () => {
  it('extracts JPA entity, mapped superclass, and DTO entity', () => {
    const base = extractJavaFileFacts(
      `
package com.fix;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.MappedSuperclass;
@JmixEntity @MappedSuperclass
public abstract class Base {}
`,
      'Base.java',
      MODULE,
    );
    expect(base.entities).toHaveLength(1);
    expect(base.entities[0].isMappedSuperclass).toBe(true);
    expect(base.entities[0].isDtoEntity).toBe(false);

    const dto = extractJavaFileFacts(
      `
package com.fix;
import io.jmix.core.metamodel.annotation.JmixEntity;
@JmixEntity(name = "dto_X")
public class XDto { }
`,
      'XDto.java',
      MODULE,
    );
    expect(dto.entities[0].entityName).toBe('dto_X');
    expect(dto.entities[0].isDtoEntity).toBe(true);
  });

  it('classifies @JmixEntity @Embeddable as embeddable, not DTO', () => {
    const embeddable = extractJavaFileFacts(
      `
package com.fix;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Embeddable;
@JmixEntity
@Embeddable
public class Address {
  private String city;
}
`,
      'Address.java',
      MODULE,
    );
    expect(embeddable.entities[0].isEmbeddable).toBe(true);
    expect(embeddable.entities[0].isDtoEntity).toBe(false);
    expect(embeddable.attributes.some((a) => a.name === 'city')).toBe(true);
  });

  it('does not emit static or static final fields as attributes', () => {
    const src = `
package com.fix;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
@JmixEntity @Entity
public class Order {
  private static final long serialVersionUID = 1L;
  public static final String DEFAULT_CODE = "NEW";
  private String number;
}
`;
    const result = extractJavaFileFacts(src, 'Order.java', MODULE);
    const names = result.attributes.map((a) => a.name);
    expect(names).toContain('number');
    expect(names).not.toContain('serialVersionUID');
    expect(names).not.toContain('DEFAULT_CODE');
  });

  it('extracts relations, fetch, mappedBy, and collection element types', () => {
    const src = `
package com.fix;
import io.jmix.core.metamodel.annotation.*;
import jakarta.persistence.*;
import java.util.List;
import java.util.Set;
import java.util.SortedSet;
import java.util.Collection;
@JmixEntity @Entity
public class Order {
  @ManyToOne(fetch = FetchType.LAZY) private Customer customer;
  @Composition @OneToMany(mappedBy = "order") private java.util.List<Line> lines;
  @OneToOne private Note note;
  @ManyToMany private Set<Tag> tags;
  @OneToMany private java.util.List<Line> utilList;
  @ManyToMany private SortedSet<Tag> sortedTags;
  @OneToMany private Collection<Tag> tagCol;
  @OneToMany(targetEntity = Line.class) private List linesExplicit;
}
`;
    const result = extractJavaFileFacts(src, 'Order.java', MODULE);
    expect(result.relations.length).toBeGreaterThanOrEqual(7);
    const kinds = result.relations.map((r) => r.kind);
    expect(kinds).toContain('MANY_TO_ONE');
    expect(kinds).toContain('ONE_TO_MANY');
    expect(kinds).toContain('ONE_TO_ONE');
    expect(kinds).toContain('MANY_TO_MANY');
    const customer = result.relations.find((r) => r.targetEntityRef === 'Customer');
    expect(customer?.fetch).toBe('LAZY');
    const lines = result.relations.find((r) => r.mappedBy === 'order');
    expect(lines?.targetEntityRef).toMatch(/Line/);
    expect(lines?.composition).toBe(true);
    const explicit = result.relations.find((r) => r.targetEntityRef === 'Line' && !r.mappedBy);
    expect(explicit).toBeDefined();
  });

  it('marks @Column(nullable = false) and equivalent JPA mappings as non-nullable', () => {
    const src = `
package com.fix;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
@JmixEntity @Entity
public class Invoice {
  @Id private Long id;
  @Column(name = "CODE", nullable = false) private String code;
  @Column(name = "NOTE", nullable = true) private String note;
  @Column(name = "TITLE") private String title;
  @NotNull private String requiredName;
  @Basic(optional = false) private String basicReq;
  @ManyToOne(optional = false) @JoinColumn(name = "CUSTOMER_ID", nullable = false) private Customer customer;
  @OneToOne(optional = false) private Receipt receipt;
  @ManyToOne(optional = true) private Customer optionalCustomer;
}
`;
    const result = extractJavaFileFacts(src, 'Invoice.java', MODULE);
    const byName = Object.fromEntries(result.attributes.map((a) => [a.name, a]));
    expect(byName.code?.jpaNotNullable).toBe(true);
    expect(byName.code?.notNull).toBeUndefined();
    expect(byName.note?.jpaNotNullable).toBeUndefined();
    expect(byName.title?.jpaNotNullable).toBeUndefined();
    expect(byName.requiredName?.notNull).toBe(true);
    expect(byName.basicReq?.jpaNotNullable).toBe(true);
    expect(byName.customer?.jpaNotNullable).toBe(true);
    expect(byName.receipt?.jpaNotNullable).toBe(true);
    expect(byName.optionalCustomer?.jpaNotNullable).toBeUndefined();
    expect(byName.id?.isId).toBe(true);
  });

  it('records parse-error gap without throwing', () => {
    const broken = extractJavaFileFacts('class {{{', 'Broken.java', MODULE);
    expect(broken.entities).toHaveLength(0);
    expect(broken.gaps).toHaveLength(1);
    expect(broken.gaps[0].kind).toBe('parse-error');
  });
});